import { z } from "zod"

import {
  gridCellKey,
  gridSourcesOf,
  itemGridOf,
} from "@imhogen/engine/fields/item-grid"
import type { FormValues } from "@imhogen/engine/fields/values"
import type { FieldError } from "@imhogen/engine/records/validate"
import type {
  ItemGridField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

const tableRows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

// An answer nobody gave is held in more than one way: left out when the page opens, and an
// empty text, an unticked box or an empty list once the form was edited anywhere.
const isEmpty = <Value>(held: Value) =>
  held === undefined ||
  held === null ||
  held === "" ||
  held === false ||
  (Array.isArray(held) && held.length === 0)

const asText = <Value>(held: Value) =>
  isEmpty(held) ? "" : JSON.stringify(held)

// A pick or a number of an item's cell, a row's own cell, or all of an item's answers.
function gridAnswerAt(
  field: ItemGridField,
  values: FormValues,
  { row, column }: FieldError
) {
  const value = itemGridOf(values[field.key])

  if (column === undefined) {
    return asText(value)
  }

  if (row === undefined) {
    return asText(value.cells[column])
  }

  const id = gridSourcesOf(field, values).rows[row]?.id ?? ""

  const item = Object.entries(value.cells).flatMap(([itemId, rows]) =>
    Object.entries(rows[id] ?? {}).flatMap(([key, held]) =>
      gridCellKey(itemId, key) === column ? [held] : []
    )
  )

  return asText(value.own[id]?.[column] ?? item[0])
}

// What stands where an error is, as text, so that two of them compare. Where the error is
// about a whole row of a table, or a cell with no key of its own in it, that is the row, and
// in any other field without cells it is the whole answer.
export function answerAt(
  tool: ToolDefinition,
  values: FormValues,
  at: FieldError
) {
  const field = tool.fields.find(({ key }) => key === at.field)
  const held = values[at.field]

  if (field?.type === "itemGrid") {
    return gridAnswerAt(field, values, at)
  }

  if (at.row === undefined || field?.type !== "table") {
    return asText(held)
  }

  const cells = tableRows.parse(held)[at.row] ?? {}
  const { column } = at

  return column !== undefined && field.columns.some(({ key }) => key === column)
    ? asText(cells[column])
    : asText(Object.entries(cells).filter(([, each]) => !isEmpty(each)))
}
