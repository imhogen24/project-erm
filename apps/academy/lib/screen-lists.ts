import type { JsonObject } from "@imhogen/engine/db/schema"
import { gridSourcesFrom } from "@imhogen/engine/records/item-grids"
import { columnOptionsFrom } from "@imhogen/engine/records/options-from"
import { toolAsShown } from "@imhogen/engine/records/shown-fields"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

// Fills a screen's pick lists and item grids from given answers alone, with no
// database read.
export async function screenWithGivenLists(
  tool: ToolDefinition,
  answers: ReadonlyMap<string, JsonObject>
): Promise<ToolDefinition> {
  const shown = toolAsShown(tool, { client: false })
  const read = async (toolId: string) => answers.get(toolId) ?? {}

  const live = await columnOptionsFrom(tool.id, read)
  const fields = await gridSourcesFrom(shown.fields, read)

  return {
    ...shown,
    fields: fields.map((field) =>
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
