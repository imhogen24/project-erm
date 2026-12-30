import type { ActionContext } from "@imhogen/engine/context"
import { getProjectOverview } from "@imhogen/engine/projects/projects"
import type { ProjectNav } from "@imhogen/ui/lib/project-nav"

import type { Workbook } from "@/db/workbook-list"
import { isSkipped } from "@/lib/phase-road"
import { isOptionalScreen } from "@/lib/optional-screens"
import { phaseStateNames, type ShownPhaseState } from "@/lib/phase-state"
import { phasePath, thesisPath } from "@/lib/project-paths"
import { phaseTitle, routes } from "@/lib/project-routes"
import { noteOfPhase } from "@/lib/road-progress"
import { isChapter, placedChapters } from "@/lib/thesis"
import { registeredTools } from "@/lib/tools"
import { approvalsInForce } from "@/server/phases/approvals"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { phasesOf } from "@/server/phases/read-phases"
import type { Project } from "@/server/projects/with-project"

// A phase as the menu has it: a folder with its screens, its name with its number, and
// where it stands.
export type PhaseFolder = ProjectNav["workbooks"][number] & {
  title: string
  state: ShownPhaseState
  // What opens it, or how many of its screens are begun: "3 of 5 started".
  note?: string
}

export type PhaseTree = {
  workbooks: PhaseFolder[]
  // The phase that opened last and is not skipped, whose folder starts open.
  newest?: Workbook
}

// The folder of the thesis in the last phase's.
const CHAPTERS = "chapters"

// The project's phases for its menu, in the order of its route, each with the
// page of its checks and sign-off, then its screens. A screen of a phase that has
// opened is a link, whatever state the phase is in. One of a phase that has not is
// greyed, and says nothing of a draft left there by an earlier route, only whether it
// was skipped. The last phase has the page of the thesis too, and its chapters in a
// folder, without those that are left out.
export async function phaseTreeOf(
  { database, actor }: ActionContext,
  { project }: { project: Pick<Project, "id" | "serviceTrack"> }
): Promise<PhaseTree> {
  const [overview, opened, approvals, states] = await Promise.all([
    getProjectOverview(database, actor, project.id, registeredTools),
    phasesOf(database, project.id),
    approvalsInForce(database, [project.id]),
    // What is stored of each phase, never its checks: they are too much for a menu.
    phaseStatesOf(database, [project.id]),
  ])

  const track = project.serviceTrack

  const leftOut = new Set(
    placedChapters({ track, phases: opened, approvals })
      .filter((chapter) => chapter.leftOut !== undefined)
      .map(({ toolId }) => toolId)
  )

  return {
    newest: opened.findLast(({ state }) => state !== "skipped")?.workbook,
    workbooks: routes[track].phases.map((phase) => {
      const { name, workbook } = phase
      const isOpened = opened.some((phase) => phase.workbook === workbook)

      const tools = overview.tools.filter(
        (tool) => tool.workbook === workbook && !leftOut.has(tool.toolId)
      )

      const hasThesis = tools.some(({ toolId }) => isChapter(toolId))

      const isLeftOut = isSkipped(
        { track, phases: opened, approvals },
        workbook
      )

      const state: ShownPhaseState = isLeftOut
        ? "skipped"
        : (states.find((each) => each.workbook === workbook)?.state ??
          "not_open")

      return {
        id: workbook,
        label: name,
        title: phaseTitle(phase),
        state,
        shut: isLeftOut ? phaseStateNames.skipped : undefined,
        note: isLeftOut
          ? undefined
          : noteOfPhase({
              track,
              opened: states,
              phase,
              screens: tools
                .filter(({ toolId }) => !isOptionalScreen(toolId))
                .map((tool) => ({ isStarted: tool.state !== "notStarted" })),
            }),
        page: {
          href: phasePath(project.id, workbook),
          label: "Checks and sign-off",
        },
        ...(hasThesis && {
          morePages: [
            { href: thesisPath(project.id), label: "Thesis", open: isOpened },
          ],
          folders: [{ id: CHAPTERS, label: "Chapters" }],
        }),
        tools: tools.map((tool) => ({
          toolId: tool.toolId,
          name: tool.name,
          ...(isChapter(tool.toolId) && { folder: CHAPTERS }),
          state: isOpened ? tool.state : "notStarted",
          open: isOpened,
          access: true,
        })),
      }
    }),
  }
}
