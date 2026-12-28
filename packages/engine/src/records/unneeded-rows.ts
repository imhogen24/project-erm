import type { Database } from "../db"
import type { JsonObject } from "../db/schema"
import { withoutUnneededCells, withUnneededRows } from "../fields/unneeded-rows"
import type { ToolDefinition } from "../tools/define-tool"
import { tools } from "../tools/registry"
import { recordHooks } from "./hooks"
import type { ToolRecord } from "./record"

type Reader = Pick<Database, "select">

type OfTool = Pick<ToolRecord, "projectId" | "toolId">

// The definition a record of this project is checked by: the tool's, with the fixed rows
// the project does not need (the hook `unneededRows`).
export async function toolOnProject(
  database: Reader,
  { projectId, toolId }: OfTool
): Promise<ToolDefinition | undefined> {
  const tool = tools.getTool(toolId)

  const unneeded =
    tool &&
    (await recordHooks().unneededRows?.(database, { projectId, toolId }))

  return unneeded ? withUnneededRows(tool, unneeded) : tool
}

// The answers a save keeps: without what was sent for a row the project does not need.
export async function withNeededCells(
  database: Reader,
  record: OfTool,
  values: JsonObject
): Promise<JsonObject> {
  const tool = await toolOnProject(database, record)

  return tool ? withoutUnneededCells(tool, values) : values
}
