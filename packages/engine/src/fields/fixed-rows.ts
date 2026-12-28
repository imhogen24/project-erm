import type { Column, TableField } from "../tools/define-tool"

import { isKept } from "./kept-ids"
import { isUnneededCell } from "./unneeded-rows"

// The number of the row at `rowIndex` in a column `numbered` from a number,
// such as "2.3" for the third row from 2, by the row alone, "3", for `true`
// or none, after a prefix and padded, such as "LP-003", or before a
// suffix, such as "3.0".
export function serialOf(
  numbered: Column["numbered"],
  rowIndex: number
): string {
  if (numbered === true || numbered === undefined) {
    return String(rowIndex + 1)
  }

  if (numbered instanceof Object && "suffix" in numbered) {
    return `${rowIndex + 1}${numbered.suffix}`
  }

  if (numbered instanceof Object) {
    return `${numbered.prefix}${String(rowIndex + 1).padStart(numbered.digits, "0")}`
  }

  return `${numbered}.${rowIndex + 1}`
}

// What a numbered column shows in a row, such as "2.3" for the third row of
// an SN column numbered from 2, or "3" for one numbered by the row alone.
// It is never typed, and stored only in a column that keeps its IDs (`keptIn`),
// where it is read from the row and never worked out from its place.
export function rowNumber<Value>(
  column: Column,
  rowIndex: number,
  row?: Readonly<Record<string, Value>>
): string | undefined {
  if (!column.numbered) {
    return undefined
  }

  return isKept(column)
    ? String(row?.[column.key] ?? "")
    : serialOf(column.numbered, rowIndex)
}

// The value a fixed row fixes in a column, or undefined where the person
// writes the cell.
export function fixedValue(
  field: TableField,
  rowIndex: number,
  columnKey: string
): string | undefined {
  return field.fixedRows?.[rowIndex]?.[columnKey]
}

// Today as YYYY-MM-DD, on the person's own clock.
function today() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")

  return `${now.getFullYear()}-${month}-${day}`
}

// What a new row starts with: each select column's starting option, and
// today in each date column that starts on it (`startsToday`).
export function newRow(field: TableField): Record<string, string> {
  return Object.fromEntries(
    field.columns.flatMap((column) => {
      if ("startsToday" in column && column.startsToday) {
        return [[column.key, today()]]
      }

      return column.startsAs === undefined
        ? []
        : [[column.key, column.startsAs]]
    })
  )
}

// The rows a table always starts with before anything is saved: its fixed
// rows, each with its other columns' starting options. A row the project does not need
// starts on none.
export function startingFixedRows(field: TableField): Record<string, string>[] {
  return (field.fixedRows ?? []).map((fixed, index) => ({
    ...newRow({
      ...field,
      columns: field.columns.filter(
        (column) => !isUnneededCell(field, index, column)
      ),
    }),
    ...fixed,
  }))
}
