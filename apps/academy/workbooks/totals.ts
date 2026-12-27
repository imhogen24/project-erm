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

// The same for one that is words, such as "8 of 8" or "100.0%".
export const totalInWords = (key: string, label: string) => ({
  ...total(key, label),
  type: "text" as const,
})
