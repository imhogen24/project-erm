import type { Reader } from "@imhogen/engine/permissions"
import { liveColumnOptionsOf } from "@imhogen/engine/records/options-from"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

// The screen with the rows of other screens its pick lists offer, as they are
// saved now. A list of another table of the same screen is filled in by the page
// as it is typed.
export async function withPickLists(
  database: Reader,
  projectId: string,
  tool: ToolDefinition
): Promise<ToolDefinition> {
  const live = await liveColumnOptionsOf(database, projectId, tool.id)

  if (live.size === 0) {
    return tool
  }

  return {
    ...tool,
    fields: tool.fields.map((field) =>
      field.type === "table"
        ? {
            ...field,
            columns: field.columns.map((column) => {
              const options = live.get(field.key)?.get(column.key)

              return column.type === "select" && options
                ? { ...column, options }
                : column
            }),
          }
        : field
    ),
  }
}
