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

// A value under the tables that the app works out, such as "5" or "4 of 5"
// (lib/process-map.ts, process-steps.ts and process-review.ts).
export const count = (key: string, label: string, section = "Totals") => ({
  key,
  label,
  type: "text" as const,
  systemFilled: true,
  section,
})
