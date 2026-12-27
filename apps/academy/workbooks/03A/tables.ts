import type { ColumnInput } from "./columns"

// A table people add rows to, whose rows keep their IDs.
export const growingTable = (
  key: string,
  label: string,
  least: number,
  columns: ColumnInput[]
) => ({
  key,
  label,
  type: "table" as const,
  required: true,
  startsWithRow: least,
  leastRows: least,
  confirmRemove: true,
  columns,
})

// Where a table keeps the highest number it gave, so none is given twice.
export const lastGiven = (key: string) => ({
  key,
  label: "Last number given",
  type: "number" as const,
  systemFilled: true,
  hidden: true,
})

// A count under the tables, such as "5" or "4 of 5" (lib/process-map.ts).
export const count = (key: string, label: string) => ({
  key,
  label,
  type: "text" as const,
  systemFilled: true,
  section: "Totals",
})
