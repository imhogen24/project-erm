import { z } from "zod"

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

const withUnit = ({ value, unit }: CarriedFact) =>
  unit ? `${value} ${unit}` : String(value)

// A number with at most two decimals: "33.33 min".
function shown(fact: CarriedFact) {
  const number = z.number().safeParse(fact.value)

  return withUnit(
    number.success ? { ...fact, value: Number(number.data.toFixed(2)) } : fact
  )
}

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
  const now = new Map(today.map((fact) => [fact.key, fact]))
  const known = new Set(carried.map(({ key }) => key))

  const rows = [
    ...carried.map((fact): FactRow => {
      const { key, label } = fact
      const row = { key, label, value: shown(fact) }
      const current = now.get(key)

      // By its key, as a fact may itself read "Removed".
      if (current === undefined) return { ...row, now: REMOVED }

      // As they are, so a change beyond the decimals shown is one too.
      if (withUnit(current) === withUnit(fact)) return row

      return shown(current) === row.value
        ? { ...row, value: withUnit(fact), now: withUnit(current) }
        : { ...row, now: shown(current) }
    }),
    ...today.flatMap((fact): FactRow[] =>
      known.has(fact.key)
        ? []
        : [{ key: fact.key, label: fact.label, now: shown(fact) }]
    ),
  ]

  return { rows, hasChanged: rows.some((row) => row.now !== undefined) }
}
