import type { JsonObject } from "../db/schema"
import { tableRows } from "../records/sourced-rows"
import type { ToolDefinition } from "../tools/define-tool"

// The tool without the tables that are left out while they have no rows
// (`leftOutWhenEmpty`). `values` are the answers with the rows as they are shown.
export function withoutEmptyTables<Tool extends Pick<ToolDefinition, "fields">>(
  tool: Tool,
  values: JsonObject
): Tool {
  const fields = tool.fields.filter(
    (field) =>
      field.type !== "table" ||
      !field.leftOutWhenEmpty ||
      tableRows.parse(values[field.key]).length > 0
  )

  return fields.length === tool.fields.length ? tool : { ...tool, fields }
}
