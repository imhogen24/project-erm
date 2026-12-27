import type { CarriedFact } from "@/lib/carried-result"

// One fact of a result, as it was carried and as its source has it now.
export type FactRow = {
  key: string
  label: string
  // Left out for a fact the source has only since.
  value?: string
  // Only where the source changed.
  now?: string
}

export type ComparedFacts = { rows: FactRow[]; hasChanged: boolean }

export const REMOVED = "Removed"

const shown = ({ value, unit }: CarriedFact) =>
  unit ? `${value} ${unit}` : String(value)

export const carriedRows = (carried: readonly CarriedFact[]): FactRow[] =>
  carried.map((fact) => ({
    key: fact.key,
    label: fact.label,
    value: shown(fact),
  }))

// The facts a project was started with beside those the same result gives today. A fact
// is known by its key, so one that moved or has another label is the same. Those that
// are new follow the others.
export function compareFacts(
  carried: readonly CarriedFact[],
  today: readonly CarriedFact[]
): ComparedFacts {
  const now = new Map(today.map((fact) => [fact.key, shown(fact)]))
  const known = new Set(carried.map(({ key }) => key))

  const rows = [
    ...carriedRows(carried).map((row): FactRow => {
      const current = now.get(row.key)

      // By its key, as a fact may itself read "Removed".
      if (current === undefined) return { ...row, now: REMOVED }

      return current === row.value ? row : { ...row, now: current }
    }),
    ...today.flatMap((fact): FactRow[] =>
      known.has(fact.key)
        ? []
        : [{ key: fact.key, label: fact.label, now: shown(fact) }]
    ),
  ]

  return { rows, hasChanged: rows.some((row) => row.now !== undefined) }
}
