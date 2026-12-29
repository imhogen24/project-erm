import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ItemGridWorked } from "@imhogen/engine/fields/item-grid"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { weightText } from "@/lib/concept-work"
import { firstById } from "@/lib/first-by-id"
import { tableOf, type GateWork } from "@/lib/gate"
import {
  rankOptions,
  rankWithShift,
  weightLeft,
  withShift,
  type Comparison,
  type Criterion,
  type Ranking,
  type Shift,
} from "@/lib/option-ranking"
import { limitOf, numberText, type LimitsNow } from "@/lib/project-limits"

import { NO, rowStates, totalsOf, YES } from "../settled-tables"
import { comparisonIn } from "./comparison"
import { NOTHING, optionName, scoreText } from "./mcda"
import { gaps, scenarios } from "./sensitivity-tables"

// The scenarios of P4.4: the comparison of P4.3 with some weight moved, and whether the
// same option still wins. The page and CHK-04 call the same functions.

export const ROBUST = "Robust winner"

export const SENSITIVE = "Sensitive to weights"

const written = z.string().catch("")

const FIELD = scenarios.field.key

export const shiftOf = ({ sensitivity_shift: shift }: LimitsNow): number =>
  shift ?? limitOf("sensitivity_shift").startsOn!

export const shiftText = (shift: number) => `${numberText(shift)}%`

const pairOf = (row: JsonObject) => ({
  more: written.parse(row.more).trim(),
  less: written.parse(row.less).trim(),
})

// What is wrong between the two picks of each scenario, or nothing. While a pick is
// missing, that is the required cell's to report.
function wrongPairs(
  payload: JsonObject | undefined,
  { criteria }: Comparison,
  by: number
): (string | undefined)[] {
  const rows = tableOf(payload, FIELD)
  const pairs = rows.map(pairOf)
  const criterionById = firstById(criteria)
  const keyOf = (pair: (typeof pairs)[number]) => JSON.stringify(pair)
  const firstOf = new Map<string, number>()

  for (const [index, pair] of pairs.entries()) {
    if (!firstOf.has(keyOf(pair))) {
      firstOf.set(keyOf(pair), index)
    }
  }

  return pairs.map(({ more, less }, index) => {
    if (less === "") {
      return undefined
    }

    if (more === less) {
      return "Pick another criterion than under More Weight On."
    }

    const from = criterionById.get(less)
    const left = from && weightLeft([from], { less, by })

    if (left !== undefined && left < 0) {
      return `${less} weighs ${weightText(left + by)}, so ${shiftText(by)} cannot be taken off.`
    }

    const same = firstOf.get(keyOf({ more, less })) ?? index

    return more !== "" && same < index
      ? `This is the same change as ${written.parse(rows[same]!.id)}.`
      : undefined
  })
}

export const scenarioProblems = (
  payload: JsonObject,
  { records, limits }: GateWork
): FieldError[] =>
  wrongPairs(payload, comparisonIn(records), shiftOf(limits)).flatMap(
    (message, row) =>
      message === undefined
        ? []
        : [{ field: FIELD, row, column: "less", message }]
  )

type Scenario = {
  id: string
  isFinished: boolean
  // The weights of the two criteria it moves, "-" while they cannot be moved.
  tested: string
  // Left out while the row is unfinished or wrong.
  ranking?: Ranking
  // Left out too while there is no base winner.
  isSame?: boolean
}

function testedText(
  criterionById: ReadonlyMap<string, Criterion>,
  shift: Shift
): string {
  const moved = withShift(
    [shift.more, shift.less].flatMap((id) => criterionById.get(id) ?? []),
    shift
  )

  const texts = moved.flatMap(({ id, weight }) =>
    weight === undefined ? [] : [`${id} ${weightText(weight)}`]
  )

  return texts.length === 2 ? texts.join(", ") : NOTHING
}

export function sensitivityIn(
  payload: JsonObject | undefined,
  { records, limits }: GateWork
) {
  const comparison = comparisonIn(records)
  const base = rankOptions(comparison)
  const by = shiftOf(limits)
  const wrong = wrongPairs(payload, comparison, by)
  const states = rowStates(scenarios, payload, records)
  const criterionById = firstById(comparison.criteria)

  const each = tableOf(payload, FIELD).map((row, index): Scenario => {
    const shift = { ...pairOf(row), by }
    const isRight = wrong[index] === undefined
    const isFinished = states[index]!.isFinished && isRight
    const ranking = isFinished ? rankWithShift(comparison, shift) : undefined

    return {
      id: states[index]!.id,
      isFinished,
      tested: isRight ? testedText(criterionById, shift) : NOTHING,
      ranking,
      ...(ranking &&
        base.winner && { isSame: ranking.winner?.id === base.winner.id }),
    }
  })

  const finished = each.filter(({ isFinished }) => isFinished).length
  const same = each.filter(({ isSame }) => isSame).length
  const isJudged = base.winner !== undefined && finished > 0

  return {
    comparison,
    base,
    each,
    finished,
    // "3 of 3", of all rows.
    sameText: isJudged ? `${same} of ${each.length}` : NOTHING,
    isJudged,
    isRobust:
      isJudged && same === each.length && each.length >= scenarios.least,
  }
}

const gapCounts = totalsOf(gaps)

export function sensitivityValues(
  payload: JsonObject,
  around: GateWork
): JsonObject {
  const { comparison, base, each, sameText, isJudged, isRobust } =
    sensitivityIn(payload, around)

  const { options } = comparison

  const scenarioScoresWorked = {
    own: Object.fromEntries(
      options.map(({ id }) => [id, { base: scoreText(base.totals.get(id)) }])
    ),
    cells: Object.fromEntries(
      each.map(({ id, ranking }) => [
        id,
        Object.fromEntries(
          options.map((option) => [
            option.id,
            { total: scoreText(ranking?.totals.get(option.id)) },
          ])
        ),
      ])
    ),
  } satisfies Omit<ItemGridWorked, "foot">

  return {
    [FIELD]: tableOf(payload, FIELD).map((row, index) => {
      const { tested, ranking, isSame } = each[index]!

      return {
        ...row,
        tested,
        winner: ranking?.winner?.id ?? NOTHING,
        same: isSame === undefined ? NOTHING : isSame ? YES : NO,
      }
    }),
    scenarioScoresWorked,
    baseWinner: base.winner ? optionName(base.winner) : NOTHING,
    sameWinner: sameText,
    robustness: isJudged ? (isRobust ? ROBUST : SENSITIVE) : NOTHING,
    ...gapCounts(payload, around.records),
  }
}
