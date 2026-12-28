import type { JsonObject } from "@imhogen/engine/db/schema"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import { isOffered } from "@/lib/mass-balance"

// A screen whose pick list offers rows of an earlier phase that the screen also holds a
// copy of, such as the unit operations on P4.1 of 03D: the list offers those of the copy.
// A draft's copy is the rows of today. That of an approved phase, and of an earlier
// version, are the rows it was judged by. `defined` still has the fields nobody sees.
export function withCopiedLists(
  tool: ToolDefinition,
  defined: ToolDefinition,
  values: JsonObject
): ToolDefinition {
  const copies = defined.fields.flatMap(({ key, inherited }) =>
    inherited && "tool" in inherited && values[key] !== undefined
      ? [{ key, tool: inherited.tool, field: inherited.field }]
      : []
  )

  if (copies.length === 0) {
    return tool
  }

  return {
    ...tool,
    fields: tool.fields.map((field) =>
      field.type !== "table"
        ? field
        : {
            ...field,
            columns: field.columns.map((column) => {
              if (
                column.type !== "select" ||
                !Array.isArray(column.optionsFrom)
              ) {
                return column
              }

              const sources = column.optionsFrom.flatMap((source) => {
                const copy = copies.find(
                  (each) =>
                    each.tool === source.tool && each.field === source.field
                )

                return copy
                  ? [{ ...source, tool: undefined, field: copy.key }]
                  : []
              })

              return sources.length === column.optionsFrom.length
                ? {
                    ...column,
                    options: ownRowOptions(sources, values).filter(isOffered),
                  }
                : column
            }),
          }
    ),
  }
}
