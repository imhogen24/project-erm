import type { JsonObject } from "@imhogen/engine/db/schema"
import { keptColumnsOf, shownIds } from "@imhogen/engine/fields/kept-ids"
import type { FieldError } from "@imhogen/engine/records/validate"

import { numberOf, textOf } from "@/lib/cell-values"
import { tableOf, type GateWork } from "@/lib/gate"
import { placedProblems, placedValues } from "@/lib/placed-machines"
import {
  limitOf,
  numberText,
  rounded,
  withUnit,
  type LimitsNow,
} from "@/lib/project-limits"
import { isRowStarted } from "@/lib/started-rows"
import {
  CLEAN,
  CROSS_TRAFFIC,
  HIGH_CARE,
  KEEP_APART,
  NOTHING,
  PAIRS,
  pairs,
  PASS,
  RAW,
  TOO_NARROW,
  ZONES,
  zones,
} from "@/workbooks/03F/space-tables"
import { NO, rowStates, YES } from "@/workbooks/settled-tables"

// The areas of a line and how close they stand: what P6.1 works out as it is typed, what
// CHK-01 and CHK-02 read, and what later phases read. Pure functions of the saved
// answers and the project's limits.

type Payload = JsonObject | undefined

const above0 = (value: number | undefined) =>
  value !== undefined && value > 0 ? value : undefined

const atLeast0 = (value: number | undefined) =>
  value !== undefined && value >= 0 ? value : undefined

const known = (values: readonly (number | undefined)[]) =>
  values.filter((value) => value !== undefined)

// The sum of the numbers that are there, or nothing when there is none.
export function sumOf(
  values: readonly (number | undefined)[]
): number | undefined {
  const numbers = known(values)

  return numbers.length === 0
    ? undefined
    : rounded(numbers.reduce((sum, value) => sum + value, 0))
}

// "3,110 kg/hr", or "-" for what cannot be worked out yet.
export const amountText = (value: number | undefined, unit = "") =>
  value === undefined ? NOTHING : `${numberText(value)}${unit}`

export const clearanceLimitOf = ({
  min_maintenance_clearance: limit,
}: LimitsNow) => limit ?? limitOf("min_maintenance_clearance").startsOn!

export const clearanceText = (value: number) =>
  withUnit(limitOf("min_maintenance_clearance"), value)

// The rows with something wrong beyond the cells' own rules, by their place.
export const wrongRowsIn = (problems: readonly FieldError[], field: string) =>
  new Set(
    problems.flatMap((each) =>
      each.field === field && each.row !== undefined ? [each.row] : []
    )
  )

// ---- The zones ----

export type Zone = {
  id: string
  name: string
  hygieneClass: string
  // In m². Nothing for a number that is missing or cannot be.
  equipArea?: number
  accessArea?: number
  totalArea?: number
  // In m, with whether it is at least the limit.
  clearance?: number
  hasRoom?: boolean
  // Somebody wrote something in the row.
  isStarted: boolean
  // Every cell holds an answer that can be.
  isComplete: boolean
}

// Every row of the first table, in its order, also one nobody has written in.
export function zonesOf(payload: Payload, limits: LimitsNow): Zone[] {
  const states = rowStates(zones, payload)
  const least = rounded(clearanceLimitOf(limits))

  return tableOf(payload, ZONES).map((row, index) => {
    const equipArea = above0(numberOf(row.equipArea))
    const accessArea = atLeast0(numberOf(row.accessArea))
    const clearance = above0(numberOf(row.clearance))

    return {
      id: textOf(row.id) ?? "",
      name: textOf(row.name) ?? "",
      hygieneClass: textOf(row.hygieneClass) ?? "",
      equipArea,
      accessArea,
      totalArea:
        equipArea === undefined || accessArea === undefined
          ? undefined
          : rounded(equipArea + accessArea),
      clearance,
      hasRoom: clearance === undefined ? undefined : rounded(clearance) >= least,
      isStarted: isRowStarted(zones.field, row),
      isComplete:
        states[index]!.isFinished &&
        equipArea !== undefined &&
        accessArea !== undefined &&
        clearance !== undefined,
    }
  })
}

// The room the whole line takes, in m²: all that is typed of its zones.
export const footprintOf = (payload: Payload): number | undefined =>
  sumOf(
    tableOf(payload, ZONES).flatMap((row) => [
      above0(numberOf(row.equipArea)),
      atLeast0(numberOf(row.accessArea)),
    ])
  )

// ---- The pairs ----

export type ZonePair = {
  id: string
  fromZone: string
  toZone: string
  // A letter of RATINGS.
  rating: string
  rationale: string
  barrier: string
  // Nothing while the team has not answered.
  hasCrossTraffic?: boolean
  isStarted: boolean
  isComplete: boolean
}

// The same for both orders of the two zones.
const keyOfPair = ({ fromZone, toZone }: Pick<ZonePair, "fromZone" | "toZone">) =>
  JSON.stringify(fromZone < toZone ? [fromZone, toZone] : [toZone, fromZone])

const endsOf = (row: JsonObject) => ({
  fromZone: textOf(row.fromZone) ?? "",
  toZone: textOf(row.toZone) ?? "",
})

export const PICK_ANOTHER = "Pick another zone."

const pairsKept = keptColumnsOf([pairs.field])[0]!

// What is wrong beyond the cells' own rules. A row that was just added is named by the ID
// its save will give it, as the page shows it.
export function spaceProblems(payload: Payload): FieldError[] {
  const zoneIds = new Set(
    tableOf(payload, ZONES).flatMap(({ id }) => textOf(id) ?? [])
  )

  const rows = tableOf(payload, PAIRS)
  const ids = shownIds(pairsKept, rows, numberOf(payload?.lastPair) ?? 0)
  const ends = rows.map(endsOf)
  const firstOf = new Map<string, number>()

  for (const [row, pair] of ends.entries()) {
    const key = keyOfPair(pair)

    if (!firstOf.has(key)) {
      firstOf.set(key, row)
    }
  }

  return [
    ...tableOf(payload, ZONES).flatMap(({ accessArea }, row) =>
      (numberOf(accessArea) ?? 0) < 0
        ? [
            {
              field: ZONES,
              row,
              column: "accessArea",
              message: "Enter 0 or more.",
            },
          ]
        : []
    ),
    ...ends.flatMap((pair, row): FieldError[] => {
      // A pick of a removed zone has a message of its own.
      if (!zoneIds.has(pair.fromZone) || !zoneIds.has(pair.toZone)) {
        return []
      }

      const at = { field: PAIRS, row, column: "toZone" }

      if (pair.fromZone === pair.toZone) {
        return [{ ...at, message: PICK_ANOTHER }]
      }

      const first = firstOf.get(keyOfPair(pair)) ?? row

      return first < row
        ? [{ ...at, message: `${ids[first]} already has these two zones.` }]
        : []
    }),
    ...placedProblems(payload),
  ]
}

// Every row of the second table, in its order, also one nobody has written in.
export function pairsOf(payload: Payload): ZonePair[] {
  const states = rowStates(pairs, payload)
  const wrong = wrongRowsIn(spaceProblems(payload), PAIRS)

  return tableOf(payload, PAIRS).map((row, index) => ({
    id: textOf(row.id) ?? "",
    ...endsOf(row),
    rating: textOf(row.rating) ?? "",
    rationale: textOf(row.rationale) ?? "",
    barrier: textOf(row.barrier) ?? "",
    hasCrossTraffic:
      row.crossTraffic === YES
        ? true
        : row.crossTraffic === NO
          ? false
          : undefined,
    isStarted: isRowStarted(pairs.field, row),
    isComplete: states[index]!.isFinished && !wrong.has(index),
  }))
}

// Each raw zone with each high-care one that no row holds together, as "ZN-01 with
// ZN-05". The sheet only counts the rows a team chose to write.
export function unratedPairs(payload: Payload): string[] {
  const held = new Set(
    tableOf(payload, PAIRS).map((row) => keyOfPair(endsOf(row)))
  )

  const ofClass = (hygieneClass: string) =>
    tableOf(payload, ZONES).flatMap((row) =>
      row.hygieneClass === hygieneClass ? (textOf(row.id) ?? []) : []
    )

  const highCare = ofClass(HIGH_CARE)

  return ofClass(RAW).flatMap((fromZone) =>
    highCare.flatMap((toZone) =>
      held.has(keyOfPair({ fromZone, toZone }))
        ? []
        : [`${fromZone} with ${toZone}`]
    )
  )
}

// ---- What the screen shows ----

const hygieneText = (hasCrossTraffic: boolean | undefined) =>
  hasCrossTraffic === undefined
    ? NOTHING
    : hasCrossTraffic
      ? CROSS_TRAFFIC
      : CLEAN

// The worked-out cells and the totals. A row nobody has written in is in no total.
export function spaceValues(
  payload: JsonObject,
  { limits, given }: Pick<GateWork, "limits" | "given">
): JsonObject {
  const all = zonesOf(payload, limits)
  const started = all.filter(({ isStarted }) => isStarted)
  const clearances = known(all.map(({ clearance }) => clearance))
  const rated = pairsOf(payload)

  return {
    [ZONES]: all.map(({ totalArea, hasRoom }) => ({
      totalArea: amountText(totalArea),
      clearanceResult:
        hasRoom === undefined ? NOTHING : hasRoom ? PASS : TOO_NARROW,
    })),
    equipmentArea: amountText(
      sumOf(all.map(({ equipArea }) => equipArea)),
      " m²"
    ),
    accessTotal: amountText(
      sumOf(all.map(({ accessArea }) => accessArea)),
      " m²"
    ),
    footprint: amountText(footprintOf(payload), " m²"),
    narrowest:
      clearances.length === 0
        ? NOTHING
        : clearanceText(Math.min(...clearances)),
    [zones.count.key]: `${started.filter(({ hasRoom }) => hasRoom).length} of ${started.length}`,
    [PAIRS]: rated.map(({ hasCrossTraffic }) => ({
      hygiene: hygieneText(hasCrossTraffic),
    })),
    pairsApart: String(
      rated.filter(({ rating }) => rating === KEEP_APART).length
    ),
    [pairs.count.key]: String(
      rated.filter(({ hasCrossTraffic }) => hasCrossTraffic).length
    ),
    ...placedValues(payload, given),
  }
}
