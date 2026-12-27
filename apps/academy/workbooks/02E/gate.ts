import { amountOf } from "@imhogen/engine/fields/computed-columns"
import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf, type Gate } from "@/lib/gate"
import { rounded } from "@/lib/project-limits"
import { BUDGET_NOT_SET, MASS_NOT_SET, totalWithin } from "@/lib/total-within"

// C-2 and C-3 are samples for development and tests, on the sample screen S2
// (samples.ts).
const partsOf = (payload: JsonObject | undefined) => tableOf(payload, "parts")

// The sum of each part's quantity times one of its other numbers. A part that
// misses either counts as nothing: its screen is not complete then.
function totalOf(payload: JsonObject | undefined, unit: string) {
  const parts = partsOf(payload)

  return parts.length === 0
    ? undefined
    : rounded(
        parts.reduce(
          (sum, part) =>
            sum + (amountOf(part.quantity) ?? 0) * (amountOf(part[unit]) ?? 0),
          0
        )
      )
}

// For development and tests, until the workbook's own screens are built.
export const unfinishedGate: Gate = {
  checks: [
    totalWithin({
      id: "C-2",
      check: "Total cost is within the budget cap",
      screen: "S2",
      limit: "budget_cap",
      total: (payload) => totalOf(payload, "unitCost"),
      empty: "No parts are filled in yet.",
      called: "the cap",
      notSet: BUDGET_NOT_SET,
      over: (total, by) =>
        `The parts cost ${total}, ${by} over the budget cap.`,
    }),
    totalWithin({
      id: "C-3",
      check: "Total dry mass is within the limit",
      screen: "S2",
      limit: "max_dry_mass",
      total: (payload) => totalOf(payload, "unitMass"),
      empty: "No parts are filled in yet.",
      called: "the limit",
      notSet: MASS_NOT_SET,
      over: (total, by) =>
        `The parts weigh ${total}, ${by} over the maximum dry mass.`,
    }),
  ],
  releases: [],
  signsFor: {},
}
