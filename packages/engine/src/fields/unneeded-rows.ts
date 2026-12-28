import { z } from "zod"

import type { JsonObject } from "../db/schema"
import type { Column, TableField, ToolDefinition } from "../tools/define-tool"

const rowsOf = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// Fixed rows a project does not need, by the key of their table: the places of the rows,
// 0 for the first.
export type UnneededRows = ReadonlyMap<string, readonly number[]>

// Whether a person would type this cell, in a fixed row their project does not need. It
// shows "-", is empty and is never asked for. What the row fixes and what the app works
// out stay as they are.
export const isUnneededCell = (
  { unneededRows, fixedRows }: Pick<TableField, "unneededRows" | "fixedRows">,
  rowIndex: number,
  {
    key,
    systemFilled,
    numbered,
  }: Pick<Column, "key" | "systemFilled" | "numbered">
): boolean =>
  unneededRows?.includes(rowIndex) === true &&
  fixedRows?.[rowIndex]?.[key] === undefined &&
  !systemFilled &&
  !numbered

// The definition as one project has it: each table with its rows that are not needed.
export function withUnneededRows(
  tool: ToolDefinition,
  unneeded: UnneededRows
): ToolDefinition {
  if (unneeded.size === 0) {
    return tool
  }

  return {
    ...tool,
    fields: tool.fields.map((field) => {
      const rows = field.type === "table" && unneeded.get(field.key)

      return rows ? { ...field, unneededRows: [...rows] } : field
    }),
  }
}

// The answers without what was typed in a row the project does not need. `tool` is the
// definition as the project has it.
export function withoutUnneededCells(
  { fields }: Pick<ToolDefinition, "fields">,
  values: JsonObject
): JsonObject {
  const next = { ...values }

  for (const field of fields) {
    if (
      field.type !== "table" ||
      !field.unneededRows?.length ||
      values[field.key] === undefined
    ) {
      continue
    }

    next[field.key] = rowsOf.parse(values[field.key]).map((row, index) =>
      Object.fromEntries(
        Object.entries(row).filter(([key]) => {
          const column = field.columns.find((each) => each.key === key)

          return !column || !isUnneededCell(field, index, column)
        })
      )
    )
  }

  return next
}
