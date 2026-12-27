import type { RegisterTable } from "./tables"

// A table of 04A as its screen has it: the table, the highest number it gave, so
// none is given twice, and the count of its settled rows under it.
export const registerFields = (
  { field, count }: RegisterTable,
  lastNumber: string
) => [
  field,
  {
    key: lastNumber,
    label: "Last number given",
    type: "number" as const,
    systemFilled: true,
    hidden: true,
  },
  {
    ...count,
    type: "text" as const,
    systemFilled: true,
    section: "Totals",
  },
]
