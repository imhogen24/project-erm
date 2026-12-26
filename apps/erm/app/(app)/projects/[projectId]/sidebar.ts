import type { ProjectNav } from "@imhogen/ui/lib/project-nav"
import type { ProjectOverview } from "@imhogen/engine/projects/projects"
import { workbooks, type Workbook } from "@/server/app-definition"
import { toolFoldersOf } from "@imhogen/engine/workflow/workflow"
import { allTools } from "@/workbooks"

// "wb01" is shown as "Workbook 1", with the figure 1 drawn large beside it.
export function workbookNumber(workbook: string) {
  return /^wb0*(\d+)$/.exec(workbook)?.[1]
}

export function workbookTitle(workbook: string) {
  const number = workbookNumber(workbook)

  return number ? `Workbook ${number}` : workbook
}

// The short name each workbook goes by in the tree.
const shortNames: Record<Workbook, string> = {
  wb01: "Onboarding",
  wb02: "Contracting",
  wb03: "Payments",
  wb04: "Team planning",
  wb05: "Engineering design",
  wb06: "Client review",
  wb07: "Procurement",
  wb08: "Fabrication",
  wb09: "Quality assurance and testing",
  wb10: "Documentation",
  wb11: "Delivery",
  wb12: "Post-delivery support",
  wb13: "Marketing",
  wb14: "Rendering",
}

// Where each tool sits in its workbook's route, so the tools a person cannot
// open take their place among the ones they can.
const routeOrder = new Map(allTools.map((tool, index) => [tool.id, index]))

const orderOf = (toolId: string) => routeOrder.get(toolId) ?? Infinity

// A folder's title without its code: "P3a — Establish the transformation
// process" reads "Establish the transformation process". The tool page
// names the tool in full.
function withoutCode(label: string) {
  return label.replace(/^\S+\s+—\s+/, "")
}

// Every workbook, in order, each with the project's tools in it. A workbook
// with no tools built yet is still listed, so the tree shows the whole path.
export function projectNav(
  overview: Pick<ProjectOverview, "id" | "name" | "serviceTrack" | "tools"> &
    Partial<Pick<ProjectOverview, "noAccess">>
): ProjectNav {
  return {
    id: overview.id,
    name: overview.name,
    tier: overview.serviceTrack === "Tier_1" ? "T1" : "T3",
    workbooks: workbooks.map((id) => {
      const { folders, folderOf } = toolFoldersOf(id)

      const readable = overview.tools
        .filter((tool) => tool.workbook === id)
        .map(({ toolId, name, state, waitingOn, cycles }) => ({
          toolId,
          name,
          state,
          open: waitingOn === null,
          access: true,
          ...(folderOf.has(toolId) && { folder: folderOf.get(toolId) }),
          ...(cycles && cycles.length > 0 && { cycles }),
        }))

      // Listed greyed out, with no state: the person's roles may not open
      // them.
      const shut = (overview.noAccess ?? [])
        .filter((tool) => tool.workbook === id)
        .map(({ toolId, name }) => ({
          toolId,
          name,
          state: "notStarted" as const,
          open: false,
          access: false,
          ...(folderOf.has(toolId) && { folder: folderOf.get(toolId) }),
        }))

      const tools = [...readable, ...shut].sort(
        (a, b) => orderOf(a.toolId) - orderOf(b.toolId)
      )

      // Only the folders holding one of the project's tools.
      const used = folders.filter((folder) =>
        tools.some((tool) => tool.folder === folder.id)
      )

      return {
        id,
        label: shortNames[id],
        ...(used.length > 0 && {
          folders: used.map(({ id, label }) => ({
            id,
            label: withoutCode(label),
          })),
        }),
        tools,
      }
    }),
  }
}
