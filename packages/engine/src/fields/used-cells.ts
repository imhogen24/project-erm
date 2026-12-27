import type { Column } from "../tools/define-tool"

// Whether a row uses a cell: always, but for a column used only for some options
// of a select in the same row (`usedWhen`), such as Academy's Up to, which only a
// "Between" target has. An unused cell shows "-", is empty and is never needed.
export function isUsed<Value>(
  column: Pick<Column, "usedWhen"> | undefined,
  row: Readonly<Record<string, Value>>
): boolean {
  const rule = column?.usedWhen

  return !rule || rule.is.some((option) => row[rule.column] === option)
}
