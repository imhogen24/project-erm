import type { JsonObject } from "@imhogen/engine/db/schema"

import type { GateCheck, GateWork } from "@/lib/gate"
import {
  limitOf,
  NOT_SET,
  rounded,
  withUnit,
  type LimitKey,
  type LimitsNow,
} from "@/lib/project-limits"

export const BUDGET_NOT_SET =
  "The budget cap is not set. Ask your supervisor to set it."

export const MASS_NOT_SET =
  "The maximum dry mass is not set. Ask your supervisor to set it."

export const PROTOTYPE_BUDGET_NOT_SET =
  "The prototype budget cap is not set. Ask your supervisor to set it."

export const POC_BUDGET_NOT_SET =
  "The PoC budget is not set. Ask your supervisor to set it."

export const BUILD_HOURS_NOT_SET =
  "The maximum build hours are not set. Ask your supervisor to set them."

export const neededWithin = (key: LimitKey, limits: LimitsNow): string => {
  const most = limits[key]

  return most === null ? NOT_SET : `At most ${withUnit(limitOf(key), most)}`
}

// How much room is left under a project limit: "0.6 kg left", "0.4 kg over", "0 left",
// or "Not set" while the limit is not set. `shown` formats the amount, when given.
export function leftText(
  key: LimitKey,
  total: number,
  most: number | null,
  shown?: (value: number) => string
): string {
  if (most === null) {
    return NOT_SET
  }

  const limit = limitOf(key)
  const left = rounded(most - total)

  if (left < 0) {
    return `${formattedWithUnit(limit, -left, shown)} over`
  }

  return left === 0 ? "0 left" : `${formattedWithUnit(limit, left, shown)} left`
}

type WithinOptions = {
  limit: LimitKey
  // The limit in "75 below the cap".
  called: string
  notSet: string
  over: (total: string, by: string) => string
  // When given, formats amounts for display (while comparison still uses `rounded`).
  shown?: (value: number) => string
}

export type LimitCheckResult = {
  found: string
  problem?: string
  note?: string
}

function formattedWithUnit(
  limit: ReturnType<typeof limitOf>,
  value: number,
  shown?: (value: number) => string
): string {
  if (!shown) {
    return withUnit(limit, value)
  }

  const text = shown(value)

  if (limit.unit === undefined) {
    return text
  }

  switch (limit.unit) {
    case "GHS":
      return `GHS ${text}`
    case "%":
      return `${text}%`
    default:
      return `${text} ${limit.unit}`
  }
}

// Compares a worked-out total against an upper limit, rounded to six decimals first.
export function withinLimit(
  total: number,
  most: number | null,
  { limit: key, called, notSet, over, shown }: WithinOptions
): LimitCheckResult {
  const limit = limitOf(key)
  const value = rounded(total)
  const found = formattedWithUnit(limit, value, shown)

  if (most === null) {
    return { found, problem: notSet }
  }

  const left = rounded(most - value)

  if (left < 0) {
    const by = shown ? shown(-left) : withUnit(limit, -left)

    return { found, problem: over(found, by) }
  }

  return left === 0
    ? { found }
    : {
        found,
        note: `${shown ? shown(left) : withUnit({ decimals: limit.decimals }, left)} below ${called}`,
      }
}

// A check that a screen's total stays at or under a project limit. `total` returns
// undefined while the screen has no rows yet, which fails with `empty` once the limit
// is set.
export function totalWithin({
  id,
  check,
  screen,
  limit: key,
  total,
  empty,
  called,
  notSet,
  over,
  shown,
}: WithinOptions & {
  id: string
  check: string
  screen: string
  total: (payload: JsonObject | undefined) => number | undefined
  empty: string
}): GateCheck {
  const limit = limitOf(key)

  return {
    id,
    check,
    screen,
    limits: [key],
    needed: (limits) => neededWithin(key, limits),
    run: ({ records, limits }: GateWork) => {
      const value = total(records[screen])
      const most = limits[key]

      if (value === undefined) {
        return {
          found: withUnit(limit, 0),
          problem: most === null ? notSet : empty,
        }
      }

      return withinLimit(value, most, {
        limit: key,
        called,
        notSet,
        over,
        shown,
      })
    },
  }
}
