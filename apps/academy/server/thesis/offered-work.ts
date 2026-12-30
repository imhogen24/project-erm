import type { Reader } from "@imhogen/engine/permissions"
import type { Column, Field } from "@imhogen/engine/tools/define-tool"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import type { Offered } from "@/lib/offered-work"
import { keptToolPath, toolPath } from "@/lib/project-paths"
import { allChapters, type OfThesis } from "@/lib/thesis"
import { isSlides } from "@/lib/tool-id"

import { approvedWorkOf, type ApprovedPhase } from "./approved-work"

// A screen that picks from approved work, and the phases it is about, none for the whole
// project.
type Picker = Pick<OfThesis, "from">

const wholeProject: Picker = { from: [] }

const pickerOf = (toolId: string): Picker | undefined =>
  isSlides(toolId)
    ? wholeProject
    : allChapters.find((chapter) => chapter.toolId === toolId)

// The approved work of the phases a screen is about, or of all for one about the whole
// project.
async function workFor(
  database: Reader,
  projectId: string,
  { from }: Picker
): Promise<ApprovedPhase[]> {
  const [project] = await database
    .select({ id: projects.id, serviceTrack: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))

  return project
    ? approvedWorkOf(database, project, from.length > 0 ? from : undefined)
    : []
}

const offeredOf = (
  { from }: Picker,
  parts: string[],
  files: string[]
): Offered => ({
  parts,
  files,
  needsPart: from.length > 0 && parts.length > 0,
})

const codesOf = (items: readonly { code: string }[]) =>
  items.map(({ code }) => code)

// What a chapter or the slides may pick now. Undefined for any other screen.
export async function offeredTo(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<Offered | undefined> {
  const picker = pickerOf(toolId)

  return (
    picker && offeredFrom(await workFor(database, projectId, picker), toolId)
  )
}

// The same from the approved work of the whole project, for a caller that asks for every
// chapter and reads it once.
export function offeredFrom(
  work: readonly ApprovedPhase[],
  toolId: string
): Offered | undefined {
  const picker = pickerOf(toolId)

  if (!picker) {
    return undefined
  }

  const its = work.filter(
    ({ phase }) =>
      picker.from.length === 0 || picker.from.includes(phase.workbook)
  )

  return offeredOf(
    picker,
    codesOf(its.flatMap(({ parts }) => parts)),
    codesOf(its.flatMap(({ files }) => files))
  )
}

type Lists = {
  options: string[]
  optionNames: Record<string, string>
  optionLinks: Record<string, { href: string; note: string }>
}

// Where a pick leads: its screen as it is, or the kept copy while its phase is open for a
// change.
export const pickPath = (
  projectId: string,
  toolId: string,
  { version, isKept }: Pick<ApprovedPhase, "version" | "isKept">
) =>
  isKept && version !== undefined
    ? keptToolPath(projectId, toolId, version)
    : toolPath(projectId, toolId)

function listOf(
  projectId: string,
  work: readonly ApprovedPhase[],
  kind: "parts" | "files"
): Lists {
  const items = work.flatMap((phase) =>
    phase[kind].map(({ code, name, toolId }) => ({
      code,
      name,
      link: {
        href: pickPath(projectId, toolId, phase),
        note: `version ${phase.version}`,
      },
    }))
  )

  return {
    options: codesOf(items),
    optionNames: Object.fromEntries(
      items.map(({ code, name }) => [code, name])
    ),
    optionLinks: Object.fromEntries(
      items.map(({ code, link }) => [code, link])
    ),
  }
}

const workOfCell = (cell: Field | Column) =>
  cell.type === "select" ? cell.optionsFromWork : undefined

// The screen with the approved work its lists offer, each part by its name with a link
// to its screen. Any screen without such a list comes back as it is.
export async function withApprovedWork(
  database: Reader,
  projectId: string,
  tool: ToolDefinition
): Promise<ToolDefinition> {
  const picker = pickerOf(tool.id)

  if (!picker) {
    return tool
  }

  const work = await workFor(database, projectId, picker)

  const filled = <Cell extends Field | Column>(cell: Cell): Cell => {
    const kind = workOfCell(cell)

    return kind ? { ...cell, ...listOf(projectId, work, kind) } : cell
  }

  return {
    ...tool,
    fields: tool.fields.map((field) =>
      field.type === "table"
        ? { ...field, columns: field.columns.map(filled) }
        : filled(field)
    ),
  }
}

// What a chapter may pick, from its lists as `withApprovedWork` filled them in.
export function offeredIn({ id, fields }: ToolDefinition): Offered | undefined {
  const picker = pickerOf(id)

  if (!picker) {
    return undefined
  }

  const optionsOf = (kind: "parts" | "files") =>
    fields
      .flatMap((field): (Field | Column)[] =>
        field.type === "table" ? field.columns : [field]
      )
      .flatMap((cell) =>
        cell.type === "select" && cell.optionsFromWork === kind
          ? cell.options
          : []
      )

  return offeredOf(picker, optionsOf("parts"), optionsOf("files"))
}
