import type { Column, TableField } from "@/lib/tool-definition"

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
// It is never typed or stored.
export function rowNumber(column: Column, rowIndex: number) {
  return column.numbered ? serialOf(column.numbered, rowIndex) : undefined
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

// What a new row starts with: each select column's starting option.
export function newRow(field: TableField): Record<string, string> {
  return Object.fromEntries(
    field.columns.flatMap((column) =>
      column.startsAs === undefined ? [] : [[column.key, column.startsAs]]
    )
  )
}

// The rows a table always starts with before anything is saved: its fixed
// rows, each with its other columns' starting options.
export function startingFixedRows(field: TableField): Record<string, string>[] {
  return (field.fixedRows ?? []).map((fixed) => ({
    ...newRow(field),
    ...fixed,
  }))
}
