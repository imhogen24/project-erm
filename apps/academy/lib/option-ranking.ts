import { inWords } from "@imhogen/engine/fields/item-grid"

import { FULL_WEIGHT, weightText } from "@/lib/concept-work"
import { namedProblem } from "@/lib/named-problem"
import { rounded } from "@/lib/project-limits"
import { ranksOf } from "@/lib/ranks"

// Options compared on weighted criteria: the scores from 1 to 5, the weighted totals,
// the ranks and the winner, and the same with some weight moved. Pure functions that
// know nothing of a screen or of what is compared.

export type Direction = "higher" | "lower"

// Left out is what nobody answered yet.
export type Criterion = { id: string; direction?: Direction; weight?: number }

export type Option = {
  id: string
  name: string
  // One that is left out has no score, and changes nobody else's.
  isIncluded: boolean
  // By the ID of the criterion.
  values: Readonly<Record<string, number | undefined>>
}

export type Comparison = {
  criteria: readonly Criterion[]
  options: readonly Option[]
}

export type Winner = { id: string; name: string; total: number }

export type Ranking = {
  // By the ID of the criterion, then of the option. A criterion that cannot be scored
  // for every included option has none.
  scores: ReadonlyMap<string, ReadonlyMap<string, number>>
  totalWeight: number
  // By the ID of the option. Empty while a weight or a score is missing.
  totals: ReadonlyMap<string, number>
  // Empty until there is a winner, or only equal totals stand in its way.
  ranks: ReadonlyMap<string, number>
} & (
  | { winner: Winner; noWinner?: undefined }
  | { winner?: undefined; noWinner: string }
)

const LEAST = 1

const MIDDLE = 3

// From the least score to the most.
const SPAN = 4

const includedIn = (options: readonly Option[]) =>
  options.filter(({ isIncluded }) => isIncluded)

// Not rounded yet: a total of rounded scores can end on another sixth decimal.
function scoresOn(
  { id, direction }: Criterion,
  options: readonly Option[]
): ReadonlyMap<string, number> | undefined {
  const values = options.flatMap((option) => {
    const value = option.values[id]

    return value === undefined ? [] : [value]
  })

  if (!direction || values.length === 0 || values.length < options.length) {
    return undefined
  }

  const lowest = Math.min(...values)
  const highest = Math.max(...values)
  const range = rounded(highest - lowest)

  const scoreOf = (value: number) =>
    range === 0
      ? MIDDLE
      : LEAST +
        (SPAN * (direction === "higher" ? value - lowest : highest - value)) /
          (highest - lowest)

  return new Map(
    options.map((option, index) => [option.id, scoreOf(values[index]!)])
  )
}

// To two decimals, as the screen of the criteria adds them up.
const sumOf = (criteria: readonly Criterion[]) =>
  Math.round(
    criteria.reduce((sum, { weight }) => sum + (weight ?? 0), 0) * 100
  ) / 100

// The first reason why there is no winner, before the totals are compared.
function missingIn(
  { criteria, options }: Comparison,
  totalWeight: number
): string | undefined {
  const included = includedIn(options)

  if (criteria.length === 0) {
    return "There are no criteria yet."
  }

  if (included.length === 0) {
    return "There are no options yet."
  }

  const unfinished = criteria.filter(
    ({ direction, weight }) => !direction || weight === undefined
  )

  const lacking = included.filter(({ values }) =>
    criteria.some(({ id }) => values[id] === undefined)
  )

  return (
    namedProblem(
      "Not complete yet",
      unfinished.map(({ id }) => id)
    ).problem ??
    namedProblem(
      "Values missing",
      lacking.map(({ id }) => id)
    ).problem ??
    (totalWeight === FULL_WEIGHT
      ? undefined
      : `The weights total ${weightText(totalWeight)}.`)
  )
}

// Ranks the included options with the weights as they are given.
export function rankOptions(comparison: Comparison): Ranking {
  const { criteria } = comparison
  const included = includedIn(comparison.options)

  const exact = new Map(
    criteria.flatMap((criterion) => {
      const held = scoresOn(criterion, included)

      return held ? [[criterion.id, held] as const] : []
    })
  )

  const isWhole =
    criteria.length > 0 &&
    criteria.every(({ id, weight }) => exact.has(id) && weight !== undefined)

  const totals = new Map(
    isWhole
      ? included.map(({ id }) => [
          id,
          rounded(
            criteria.reduce(
              (sum, criterion) =>
                sum + criterion.weight! * exact.get(criterion.id)!.get(id)!,
              0
            ) / FULL_WEIGHT
          ),
        ])
      : []
  )

  const scores = new Map(
    [...exact].map(([criterion, held]) => [
      criterion,
      new Map([...held].map(([id, score]) => [id, rounded(score)])),
    ])
  )

  const totalWeight = sumOf(criteria)
  const missing = missingIn(comparison, totalWeight)

  if (missing !== undefined) {
    return {
      scores,
      totalWeight,
      totals,
      ranks: new Map(),
      noWinner: missing,
    }
  }

  const rankOf = ranksOf([...totals.values()])

  const ranks = new Map(
    [...totals].map(([id, total]) => [id, rankOf.get(total)!])
  )

  const best = included.filter(({ id }) => ranks.get(id) === 1)
  const [first] = best

  return {
    scores,
    totalWeight,
    totals,
    ranks,
    ...(best.length === 1
      ? {
          winner: {
            id: first!.id,
            name: first!.name,
            total: totals.get(first!.id)!,
          },
        }
      : {
          noWinner: `${inWords(best.map(({ id }) => id))} have the same total.`,
        }),
  }
}

export type Shift = {
  // The IDs of the criterion that gets the weight and of the one it is taken from.
  more: string
  less: string
  // Percentage points: 10 makes 15% into 25%.
  by: number
}

// What is left of the weight that is taken from, below 0 when it is less than the
// shift. Undefined while that criterion has no weight.
export function weightLeft(
  criteria: readonly Criterion[],
  { less, by }: Pick<Shift, "less" | "by">
): number | undefined {
  const weight = criteria.find(({ id }) => id === less)?.weight

  return weight === undefined ? undefined : rounded(weight - by)
}

// The criteria with some weight moved from one to another.
export const withShift = (
  criteria: readonly Criterion[],
  { more, less, by }: Shift
): Criterion[] =>
  criteria.map((criterion) => {
    const moved =
      (criterion.id === more ? by : 0) - (criterion.id === less ? by : 0)

    return criterion.weight === undefined
      ? criterion
      : { ...criterion, weight: rounded(criterion.weight + moved) }
  })

// The same options with some weight moved. The scores stay as they are.
export const rankWithShift = (
  { criteria, options }: Comparison,
  shift: Shift
): Ranking => rankOptions({ criteria: withShift(criteria, shift), options })
