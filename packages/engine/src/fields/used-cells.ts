import type { Column, Field } from "../tools/define-tool"

// Whether a row uses a cell: always, but for a column used only for some options
// of a select in the same row (`usedWhen`), such as Academy's Up to, which only a
// "Between" target has. An unused cell shows "-", or is left out of a card, is empty
// and is never needed.
export function isUsed<Value>(
  column: Pick<Column, "usedWhen"> | undefined,
  row: Readonly<Record<string, Value>>
): boolean {
  const rule = column?.usedWhen

  return !rule || rule.is.some((option) => row[rule.column] === option)
}

// Whether the app fills this cell in this row: always for a `systemFilled` column,
// or in the rows matched by `systemWhen` (such as DFM-01's Actual and DFM-04's
// Target and Actual).
export function isSystemCell<Value>(
  column: Pick<Column, "systemFilled" | "systemWhen"> | undefined,
  row: Readonly<Record<string, Value>>
): boolean {
  if (column?.systemFilled) {
    return true
  }

  const rule = column?.systemWhen

  return (
    rule !== undefined && rule.is.some((option) => row[rule.column] === option)
  )
}

type Warnable = Pick<Field, "type"> & {
  warns?: true | { endsWith: string } | { startsWith: string }
}

// Whether a system-filled field or cell's shown value should read in the destructive
// colour: any non-empty value for `warns: true`, or one that ends with `endsWith` or
// starts with `startsWith`.
export function isWarningText(cell: Warnable | Column, shown: string): boolean {
  if (!("warns" in cell) || cell.warns === undefined || shown === "") {
    return false
  }

  if (cell.warns === true) {
    return true
  }

  return "startsWith" in cell.warns
    ? shown.startsWith(cell.warns.startsWith)
    : shown.endsWith(cell.warns.endsWith)
}

// What a cell's text means (`tones`). A text the app works out may go on after a comma,
// such as "Started, IGA-2026-460".
export function toneOf(
  column: Column,
  shown: string
): "good" | "bad" | "done" | undefined {
  if (column.tones === undefined) {
    return undefined
  }

  return column.type === "text"
    ? column.tones[shown.split(",")[0]!]
    : column.tones[shown]
}

// What a cell is called in its row: the column's label, or the one its row's choice
// gives it (`labelWhen`), such as "Allowable (MPa)" for the limit of a stress. A table
// with a header shows the column's label over it.
export function cellLabel<Value>(
  { label, labelWhen = [] }: Pick<Column, "label" | "labelWhen">,
  row: Readonly<Record<string, Value>>
): string {
  for (const { column, is } of labelWhen) {
    const own = Object.entries(is).find(([option]) => row[column] === option)

    if (own) {
      return own[1]
    }
  }

  return label
}
