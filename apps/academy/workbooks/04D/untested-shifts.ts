import {
  rankOptions,
  rankWithShift,
  weightLeft,
  type Comparison,
  type Shift,
} from "@/lib/option-ranking"
import { rounded } from "@/lib/project-limits"

// The changes of weight the team did not test and that give another winner. A team picks
// which changes it tests, so it may have picked only those that do no harm.

type Pair = Pick<Shift, "more" | "less">

export type OtherWinner = Pair & {
  // The option that wins after the change, or none when several share the first place.
  winner?: string
  // How far the option that wins now is then behind the first place.
  behind: number
}

// Tries every change of the size `by` from one criterion to another, in the order of the
// criteria: first the one the weight is taken from. Leaves out what is in `tested`, and
// what takes more than a criterion has. Empty while nothing wins now.
export function untestedOtherWinners(
  comparison: Comparison,
  { by, tested }: { by: number; tested: readonly Pair[] }
): OtherWinner[] {
  const { winner } = rankOptions(comparison)

  if (!winner) {
    return []
  }

  const { criteria } = comparison

  const isTested = (pair: Pair) =>
    tested.some(({ more, less }) => more === pair.more && less === pair.less)

  return criteria.flatMap(({ id: less }) => {
    const left = weightLeft(criteria, { less, by })

    if (left === undefined || left < 0) {
      return []
    }

    return criteria.flatMap(({ id: more }): OtherWinner[] => {
      if (more === less || isTested({ more, less })) {
        return []
      }

      const { winner: next, totals } = rankWithShift(comparison, {
        more,
        less,
        by,
      })

      if (next?.id === winner.id) {
        return []
      }

      const highest = Math.max(...totals.values())

      return [
        {
          more,
          less,
          ...(next && { winner: next.id }),
          behind: rounded(highest - totals.get(winner.id)!),
        },
      ]
    })
  })
}

// The one where the option that wins now falls furthest behind. Of equal ones the first.
export const clearestOf = (
  changes: readonly OtherWinner[]
): OtherWinner | undefined =>
  changes.reduce<OtherWinner | undefined>(
    (clearest, each) =>
      clearest && clearest.behind >= each.behind ? clearest : each,
    undefined
  )
