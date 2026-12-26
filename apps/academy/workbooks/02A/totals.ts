// A total under a table, worked out from its rows as they are typed
// (lib/live-values.ts).
export const total = (key: string, label: string) => ({
  key,
  label,
  type: "number" as const,
  systemFilled: true,
  section: "Totals",
})

// Where a table keeps the highest number it gave, so none is given twice.
export const lastNumber = (key: string) => ({
  key,
  label: "Last number given",
  type: "number" as const,
  systemFilled: true,
  hidden: true,
})
