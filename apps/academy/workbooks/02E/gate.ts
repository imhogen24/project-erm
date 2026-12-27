import { amountOf } from "@imhogen/engine/fields/computed-columns"
import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf, type Gate, type GateCheck, type GateWork } from "@/lib/gate"
import {
  limitOf,
  NOT_SET,
  rounded,
  withUnit,
  type LimitKey,
} from "@/lib/project-limits"

// C-2 and C-3 are samples for development and tests, on the sample screen S2
// (samples.ts).
const partsOf = (payload: JsonObject | undefined) => tableOf(payload, "parts")

// The sum of each part's quantity times one of its other numbers. A part that
// misses either counts as nothing: its screen is not complete then.
const totalOf = (payload: JsonObject | undefined, unit: string) =>
  rounded(
    partsOf(payload).reduce(
      (sum, part) =>
        sum + (amountOf(part.quantity) ?? 0) * (amountOf(part[unit]) ?? 0),
      0
    )
  )

// A check that a total of S2 stays at or under a limit.
function totalWithin({
  id,
  check,
  limit: key,
  unit,
  called,
  notSet,
  over,
}: {
  id: string
  check: string
  limit: LimitKey
  unit: "unitCost" | "unitMass"
  // The limit in "75 below the cap".
  called: string
  notSet: string
  over: (total: string, by: string) => string
}): GateCheck {
  const limit = limitOf(key)

  return {
    id,
    check,
    screen: "S2",
    limits: [key],
    needed: (limits) =>
      limits[key] === null
        ? NOT_SET
        : `At most ${withUnit(limit, limits[key])}`,
    run: ({ records, limits }: GateWork) => {
      const total = totalOf(records.S2, unit)
      const found = withUnit(limit, total)
      const most = limits[key]

      if (most === null) {
        return { found, problem: notSet }
      }

      if (partsOf(records.S2).length === 0) {
        return { found, problem: "No parts are filled in yet." }
      }

      const left = rounded(most - total)

      if (left < 0) {
        return { found, problem: over(found, withUnit(limit, -left)) }
      }

      return left === 0
        ? { found }
        : {
            found,
            note: `${withUnit({ decimals: limit.decimals }, left)} below ${called}`,
          }
    },
  }
}

// For development and tests, until the workbook's own screens are built.
export const unfinishedGate: Gate = {
  checks: [
    totalWithin({
      id: "C-2",
      check: "Total cost is within the budget cap",
      limit: "budget_cap",
      unit: "unitCost",
      called: "the cap",
      notSet: "The budget cap is not set. Ask your supervisor to set it.",
      over: (total, by) =>
        `The parts cost ${total}, ${by} over the budget cap.`,
    }),
    totalWithin({
      id: "C-3",
      check: "Total dry mass is within the limit",
      limit: "max_dry_mass",
      unit: "unitMass",
      called: "the limit",
      notSet: "The maximum dry mass is not set. Ask your supervisor to set it.",
      over: (total, by) =>
        `The parts weigh ${total}, ${by} over the maximum dry mass.`,
    }),
  ],
  releases: [],
  signsFor: {},
}
