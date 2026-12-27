import type { Column } from "../tools/define-tool"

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
