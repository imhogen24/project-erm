import { commentRowsOf } from "@imhogen/engine/comments/comment-rows"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { keptColumnsOf } from "@imhogen/engine/fields/kept-ids"
import type { Reader } from "@imhogen/engine/permissions"
import { pickedFrom } from "@imhogen/engine/records/project-reads"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { listTools } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"

import { projects, type ProjectPhase } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import {
  checkLink,
  rowLink,
  screenLink,
  type LinkTarget,
} from "@/lib/minutes/record-link"
import { textIn } from "@/lib/minutes/rows"
import { phasePath, toolPath } from "@/lib/project-paths"
import { shownToolId, toolTitle } from "@/lib/tool-id"
import { leftOutChapters } from "@/server/thesis/left-out"
// The screens and what they hold.
import "@/lib/tools"

// What a row of a table with IDs says: its first cell that people type words in.
function wordsOf(
  tool: ToolDefinition,
  payload: JsonObject,
  at: { field: string; key: string }
): string | undefined {
  const table = tool.fields.find(({ key }) => key === at.field)
  const [kept] = table ? keptColumnsOf([table]) : []

  if (!kept || table?.type !== "table") {
    return undefined
  }

  const row = tableOf(payload, at.field).find(
    (each) => each[kept.column] === at.key
  )

  return table.columns
    .filter(
      ({ type, numbered, systemFilled }) =>
        (type === "text" || type === "longText") && !numbered && !systemFilled
    )
    .map(({ key }) => (row ? textIn(row, key) : ""))
    .find((words) => words !== "")
}

async function targetsIn(
  database: Reader,
  projectId: string,
  workbook: Workbook,
  leftOut: ReadonlySet<string>
): Promise<LinkTarget[]> {
  const targets: LinkTarget[] = []

  const tools = listTools().filter(
    (each) => each.workbook === workbook && !leftOut.has(each.id)
  )

  for (const tool of tools) {
    const toolId = tool.id
    const path = toolPath(projectId, toolId)
    const payload = await pickedFrom(database, projectId, toolId)

    const rows = await commentRowsOf(database, { projectId, toolId, payload })

    targets.push(
      {
        link: screenLink(toolId),
        name: toolTitle({ toolId, name: tool.name }),
        path,
      },
      ...rows.map(({ field, table, key, name }) => ({
        link: rowLink(toolId, field, key),
        name: `${shownToolId(toolId)} · ${name}`,
        words: wordsOf(tool, payload, { field, key }) ?? table,
        path,
      }))
    )
  }

  return [
    ...targets,
    ...gateOf(workbook).checks.map(({ id, check }) => ({
      link: checkLink(workbook, id),
      name: id,
      words: check,
      path: phasePath(projectId, workbook),
    })),
  ]
}

// Everything minutes can point at now: the screens, the rows with a lasting name and
// the checks of every phase that has opened, as each is called now. A chapter the
// thesis leaves out has no page to open, so it is not among them.
export async function linkTargets(
  database: Reader,
  projectId: string,
  phases: readonly Pick<ProjectPhase, "workbook">[]
): Promise<LinkTarget[]> {
  const found: LinkTarget[] = []

  const [project] = await database
    .select({ track: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))

  if (!project) {
    return found
  }

  for (const { workbook } of phases) {
    const leftOut = await leftOutChapters(database, {
      projectId,
      track: project.track,
      workbook,
    })

    found.push(...(await targetsIn(database, projectId, workbook, leftOut)))
  }

  return found
}
