import type { JsonObject } from "@imhogen/engine/db/schema"
import { ACROSS, type ItemGridWorked } from "@imhogen/engine/fields/item-grid"

import { decimalText } from "@/lib/concept-choice"
import { weightText } from "@/lib/concept-work"
import type { GateWork } from "@/lib/gate"
import { rankOptions, type Winner } from "@/lib/option-ranking"

import { comparisonIn } from "./comparison"

// What the app works out on P4.3 and says of a winner. Nobody types any of it.

export const NOTHING = "-"

export const scoreText = (score: number | undefined) =>
  score === undefined ? NOTHING : decimalText(score, 2)

// "ALT-03 Hybrid".
export const optionName = ({ id, name }: { id: string; name: string }) =>
  `${id} ${name}`.trim()

const winnerText = (winner: Winner) =>
  `${optionName(winner)}, ${scoreText(winner.total)}`

export function mcdaValues(
  _payload: JsonObject,
  { records }: Pick<GateWork, "records">
): JsonObject {
  const comparison = comparisonIn(records)
  const { criteria, options } = comparison

  const { scores, totals, ranks, totalWeight, winner, noWinner } =
    rankOptions(comparison)

  const byOption = <Held>(of: (id: string) => Held): Record<string, Held> =>
    Object.fromEntries(options.map(({ id }) => [id, of(id)]))

  const scoresWorked = {
    own: Object.fromEntries(
      criteria.map(({ id, weight }) => [
        id,
        { weight: weight === undefined ? NOTHING : weightText(weight) },
      ])
    ),
    cells: byOption((option) =>
      Object.fromEntries(
        criteria.map(({ id }) => [
          id,
          { score: scoreText(scores.get(id)?.get(option)) },
        ])
      )
    ),
    foot: {
      total: {
        own: { weight: weightText(totalWeight) },
        items: byOption((id) => ({ score: scoreText(totals.get(id)) })),
      },
      rank: {
        items: byOption((id) => ({
          [ACROSS]: String(ranks.get(id) ?? NOTHING),
        })),
      },
    },
  } satisfies ItemGridWorked

  return {
    scoresWorked,
    winner: winner ? winnerText(winner) : `${NOTHING}\n${noWinner}`,
    scoreChart: options.flatMap((option) => {
      const total = totals.get(option.id)

      return total === undefined
        ? []
        : [{ option: optionName(option), score: Number(scoreText(total)) }]
    }),
  }
}
