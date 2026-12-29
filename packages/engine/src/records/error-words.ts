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
  itemIds: ReadonlySet<string>,
  column: string
): string {
  const own = [...field.before, ...field.after].find(
    ({ key }) => key === column
  )

  if (own) {
    return own.label
  }

  const itemOf = (key: string) => column.slice(0, -key.length - 1)

  const cell = field.cells.find(
    ({ key }) => column.endsWith(` ${key}`) && itemIds.has(itemOf(key))
  )

  return cell ? `${itemOf(cell.key)} ${cell.label}` : column
}

// How the errors of one field are named. Its rows are read and named once, however many
// errors it has.
function namingOf(
  field: Field,
  values: JsonObject
): (error: FieldError) => string {
  if (field.type === "itemGrid") {
    const { items, rows } = gridSourcesOf(field, values)
    const names = rowNamesOf(field, rows)
    const itemIds = new Set(items.map(({ id }) => id))

    return ({ row, column }) =>
      inOneLine(
        field.label,
        row === undefined ? undefined : names[row],
        column === undefined ? undefined : gridColumn(field, itemIds, column)
      )
  }

  if (field.type !== "table") {
    return () => field.label
  }

  const rows = rowsIn(values[field.key])
  const names = rowNamesOf(field, rows)

  return ({ row, column }) => {
    if (row === undefined) {
      return field.label
    }

    const cell = field.columns.find((each) => each.key === column)

    return inOneLine(
      field.label,
      names[row] ?? `Row ${row + 1}`,
      cell ? cellLabel(cell, rows[row] ?? {}) : column
    )
  }
}

// The answer each error is about, from the words of the definition, or the error's own
// key for a field the definition does not have. `values` are those that were checked.
export function wordsOfErrors(
  fields: readonly Field[],
  values: JsonObject,
  errors: readonly FieldError[]
): string[] {
  const namings = new Map<string, (error: FieldError) => string>()

  return errors.map((error) => {
    const known = namings.get(error.field)

    if (known) {
      return known(error)
    }

    const field = fields.find(({ key }) => key === error.field)
    const naming = field ? namingOf(field, values) : () => error.field

    namings.set(error.field, naming)

    return naming(error)
  })
}
