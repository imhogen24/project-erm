import type { JsonObject } from "@imhogen/engine/db/schema"
import { inWords } from "@imhogen/engine/fields/item-grid"
import type { FieldError } from "@imhogen/engine/records/validate"

import { numberOf, textOf } from "@/lib/cell-values"
import { tableOf, type GateWork } from "@/lib/gate"
import { numberText, rounded } from "@/lib/project-limits"
import {
  amountText,
  PICK_ANOTHER,
  sumOf,
  wrongRowsIn,
} from "@/lib/space-slp"
import { isRowStarted } from "@/lib/started-rows"
import {
  ANOTHER_ZONE,
  CRITERIA,
  criteria,
  LAYOUTS,
  layoutsTable,
  MOVES,
  moves,
} from "@/workbooks/03F/layout-tables"
import { NOTHING } from "@/workbooks/03F/space-tables"
import { rowStates } from "@/workbooks/settled-tables"

// How three layouts compare: what P6.2 works out as it is typed, what CHK-03 and CHK-04
// read, and what later phases read. Pure functions of the saved answers.

type Payload = JsonObject | undefined

const FULL_WEIGHT = 100

const above0 = (value: number | undefined) =>
  value !== undefined && value > 0 ? value : undefined

const isScore = (value: number) =>
  value >= 1 && value <= 5 && Number(value.toFixed(1)) === value

export type Layout = { layout: string; name: string }

// The three layouts with the names the team gave them, "" for none yet.
export const layoutsOf = (payload: Payload): Layout[] => {
  const rows = tableOf(payload, layoutsTable.key)

  return LAYOUTS.map(({ layout }, index) => ({
    layout,
    name: textOf(rows[index]?.name) ?? "",
  }))
}

// "Layout B: U-Cell Zoned".
export const layoutText = ({ layout, name }: Layout) =>
  name === "" ? layout : `${layout}: ${name}`

// The places of the best of three, more than one when they are equal. Nothing while one
// of them is missing.
function bestOf(
  values: readonly (number | undefined)[],
  best: (...numbers: number[]) => number
): number[] {
  const numbers = values.flatMap((value) => value ?? [])

  if (numbers.length < values.length) {
    return []
  }

  const found = best(...numbers)

  return numbers.flatMap((value, index) => (value === found ? [index] : []))
}

// ---- What is wrong beyond the cells' own rules ----

const weightTotalOf = (payload: Payload) =>
  sumOf(tableOf(payload, CRITERIA).map(({ weight }) => numberOf(weight)))

// Why the weights cannot be used, or nothing when they total 100%.
export function weightsProblem(payload: Payload): string | undefined {
  const total = weightTotalOf(payload) ?? 0

  return total === FULL_WEIGHT
    ? undefined
    : `The weights total ${numberText(total)}%. They must total 100%.`
}

export function layoutProblems(payload: Payload): FieldError[] {
  const weights = weightsProblem(payload)

  return [
    ...tableOf(payload, MOVES).flatMap((row, index) =>
      row.goesTo === ANOTHER_ZONE &&
      textOf(row.toZone) !== undefined &&
      textOf(row.toZone) === textOf(row.fromZone)
        ? [{ field: MOVES, row: index, column: "toZone", message: PICK_ANOTHER }]
        : []
    ),
    ...tableOf(payload, CRITERIA).flatMap((row, index) => {
      const at = { field: CRITERIA, row: index }
      const weight = numberOf(row.weight)

      return [
        ...(weight !== undefined && weight <= 0
          ? [
              {
                ...at,
                column: "weight",
                message: "The weight must be more than 0.",
              },
            ]
          : []),
        ...LAYOUTS.flatMap(({ score }) => {
          const value = numberOf(row[score])

          return value === undefined || isScore(value)
            ? []
            : [
                {
                  ...at,
                  column: score,
                  message:
                    "Enter a score from 1 to 5, with at most one decimal.",
                },
              ]
        }),
      ]
    }),
    ...(weights === undefined ? [] : [{ field: CRITERIA, message: weights }]),
  ]
}

// ---- The moves ----

export type Move = {
  id: string
  // In kg/hr, and in m for each layout. Nothing for a number that is missing or not
  // above 0.
  mass?: number
  distances: (number | undefined)[]
  // The mass times the shortest distance, with every layout that has it.
  bestMoment?: number
  shortest: string[]
  isComplete: boolean
}

// Every move in its order. A pick of a zone that is not on P6.1 is no answer.
export function movesOf(records: GateWork["records"], payload: Payload): Move[] {
  const states = rowStates(moves, payload, records)
  const wrong = wrongRowsIn(layoutProblems(payload), MOVES)

  return tableOf(payload, MOVES).map((row, index) => {
    const mass = above0(numberOf(row.mass))

    const distances = LAYOUTS.map(({ distance }) =>
      above0(numberOf(row[distance]))
    )

    const shortest = bestOf(distances, Math.min)
    const least = distances[shortest[0] ?? -1]

    return {
      id: textOf(row.id) ?? "",
      mass,
      distances,
      bestMoment:
        mass === undefined || least === undefined
          ? undefined
          : rounded(mass * least),
      shortest: shortest.map((place) => LAYOUTS[place]!.layout),
      isComplete:
        states[index]!.isFinished &&
        !wrong.has(index) &&
        mass !== undefined &&
        shortest.length > 0,
    }
  })
}

// The flow moment of each layout, over the complete moves only, so the layouts are always
// compared on the same ones.
export const flowMomentsOf = (all: readonly Move[]): (number | undefined)[] =>
  LAYOUTS.map((_, place) =>
    sumOf(
      all.flatMap(({ mass, distances, isComplete }) =>
        isComplete ? [mass! * distances[place]!] : []
      )
    )
  )

// The layouts with the lowest flow moment, more than one when they are equal.
export function lowestLayoutsOf(
  payload: Payload,
  all: readonly Move[]
): Layout[] {
  const layouts = layoutsOf(payload)

  return bestOf(flowMomentsOf(all), Math.min).map((place) => layouts[place]!)
}

// ---- The criteria and the winner ----

export type Criterion = { id: string; isComplete: boolean }

export function criteriaOf(payload: Payload): Criterion[] {
  const states = rowStates(criteria, payload)
  const wrong = wrongRowsIn(layoutProblems(payload), CRITERIA)

  return tableOf(payload, CRITERIA).map(({ id }, index) => ({
    id: textOf(id) ?? "",
    isComplete: states[index]!.isFinished && !wrong.has(index),
  }))
}

// The weighted score of each layout. Nothing while a criterion somebody wrote in misses
// its weight or its score of that layout.
export function weightedScoresOf(payload: Payload): (number | undefined)[] {
  const rows = tableOf(payload, CRITERIA).filter((row) =>
    isRowStarted(criteria.field, row)
  )

  return LAYOUTS.map(({ score }) => {
    const parts = rows.map((row) => {
      const weight = above0(numberOf(row.weight))
      const value = numberOf(row[score])

      return weight === undefined || value === undefined || !isScore(value)
        ? undefined
        : (weight * value) / 100
    })

    return parts.includes(undefined) ? undefined : sumOf(parts)
  })
}

export type Choice = {
  // With its total. Only when every criterion is complete, the weights total 100% and
  // no other layout has as much.
  winner?: Layout & { total: number }
  // "Layout A and Layout B have the same total."
  tie?: string
}

export function chooseLayout(payload: Payload): Choice {
  const totals = weightedScoresOf(payload)
  const highest = bestOf(totals, Math.max)

  if (highest.length > 1) {
    return {
      tie: `${inWords(highest.map((place) => LAYOUTS[place]!.layout))} have the same total.`,
    }
  }

  const [place] = highest

  return place === undefined ||
    weightsProblem(payload) !== undefined ||
    criteriaOf(payload).some(({ isComplete }) => !isComplete)
    ? {}
    : { winner: { ...layoutsOf(payload)[place]!, total: totals[place]! } }
}

// The layout a later phase goes on with, by the saved answers of P6.2.
export const winningLayoutOf = (payload: Payload) =>
  chooseLayout(payload).winner

// ---- What the screen shows ----

export function layoutValues(
  payload: JsonObject,
  { records }: Pick<GateWork, "records">
): JsonObject {
  const all = movesOf(records, payload)
  const moments = flowMomentsOf(all)
  const scores = weightedScoresOf(payload)
  const winner = winningLayoutOf(payload)

  return {
    [MOVES]: all.map(({ bestMoment, shortest }) => ({
      bestMoment: amountText(bestMoment),
      shortestPath: shortest.join(", ") || NOTHING,
    })),
    [moves.count.key]: amountText(sumOf(all.map(({ mass }) => mass)), " kg/hr"),
    ...Object.fromEntries(
      LAYOUTS.flatMap(({ distance, score }, place) => [
        [`${distance}Moment`, amountText(moments[place])],
        [`${score}Weighted`, amountText(scores[place])],
      ])
    ),
    lowestMoment:
      lowestLayoutsOf(payload, all).map(layoutText).join(", ") || NOTHING,
    [criteria.count.key]: amountText(weightTotalOf(payload), "%"),
    winningLayout: winner ? layoutText(winner) : NOTHING,
  }
}

