import { z } from "zod"

import type { JsonObject } from "../db/schema"
import { namedRows } from "../fields/comment-rows"
import { gridSourcesOf } from "../fields/item-grid"
import { rowNameOf } from "../fields/own-rows"
import { cellLabel } from "../fields/used-cells"
import type { Field, ItemGridField } from "../tools/define-tool"

import type { FieldError } from "./validate"

// The name of an answer in words, for a list of what is missing away from the screen:
// "Problem Statement", or "Master design specification, DS-004, Unit".

const rowsOf = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// The rows a field holds, as its cells are counted.
export const rowsIn = (value: JsonObject[string] | undefined): JsonObject[] =>
  rowsOf.parse(value)

// What each row of a field is called: as its comments call it, or else by the table's own
// rule, or else by its place, "Row 3".
export function rowNamesOf<Value>(
  field: Field,
  rows: readonly Readonly<Record<string, Value>>[]
): string[] {
  const named = namedRows(field, rows)

  return rows.map((row, index) => {
    const known = named[index]

    if (known && known.key.trim() !== "") {
      return known.name
    }

    return (
      (field.type === "table" ? rowNameOf(field, row, index) : undefined) ??
      `Row ${index + 1}`
    )
  })
}

// The parts, one after the other, without those there are none of.
export const inOneLine = (...parts: (string | undefined)[]) =>
  parts.filter((part) => part !== undefined && part !== "").join(", ")

// What a grid calls the cell of an error: a row's own column by its label, an item's by
// the item's ID and the cell's label, "C1 Score", and all of an item's by its ID.
function gridColumn(
  field: ItemGridField,
  items: readonly { id: string }[],
  column: string
): string {
  const own = [...field.before, ...field.after].find(
    ({ key }) => key === column
  )

  if (own) {
    return own.label
  }

  const item = items.find(({ id }) => column.startsWith(`${id} `))
  const cell = field.cells.find(({ key }) => column === `${item?.id} ${key}`)

  return item && cell ? `${item.id} ${cell.label}` : column
}

// The answer an error is about, from the words of the definition, or the error's own key
// for a field the definition does not have. `values` are those that were checked.
export function wordsOfError(
  fields: readonly Field[],
  values: JsonObject,
  { field: key, row, column }: FieldError
): string {
  const field = fields.find((each) => each.key === key)

  if (!field) {
    return key
  }

  if (field.type === "itemGrid") {
    const { items, rows } = gridSourcesOf(field, values)

    return inOneLine(
      field.label,
      row === undefined ? undefined : rowNamesOf(field, rows)[row],
      column === undefined ? undefined : gridColumn(field, items, column)
    )
  }

  if (field.type !== "table" || row === undefined) {
    return field.label
  }

  const rows = rowsIn(values[key])
  const cell = field.columns.find((each) => each.key === column)

  return inOneLine(
    field.label,
    rowNamesOf(field, rows)[row] ?? `Row ${row + 1}`,
    cell ? cellLabel(cell, rows[row] ?? {}) : column
  )
}
