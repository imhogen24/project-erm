import { amountOf } from "@imhogen/engine/fields/computed-columns"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import type { Gate, GateCheck, GateWork } from "@/lib/gate"
import {
  limitOf,
  NOT_SET,
  rounded,
  withUnit,
  type LimitKey,
} from "@/lib/project-limits"

// The gate AG-1 at the end of P1, from the tab AG-1 Gate Sign-Off of 02A. Its
// own checks and release list come with the workbook's screens.
export const gate: Gate = {
  checks: [],
  releases: [],
  signsFor: {
    PL: "Completeness and cycle plan",
    DE: "Life phases, requirements and specification",
    AN: "Environmental and regulatory limits",
  },
}

// Everything under here is a sample for development and tests, on the sample
// screens S1 and S2 (samples.ts).

const VERIFIED = "Verified"

const rows = z.array(z.record(z.string(), z.json())).catch([])

const status = z.string().catch("")

const partsOf = (payload: JsonObject | undefined) => rows.parse(payload?.parts)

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

export const sampleGate: Gate = {
  ...gate,
  checks: [
    {
      id: "C-1",
      check: "The problem is verified",
      screen: "S1",
      limits: [],
      needed: () => VERIFIED,
      run: ({ records }) => {
        const found = status.parse(records.S1?.verificationStatus)

        return found === VERIFIED
          ? { found }
          : {
              found: found || "-",
              problem: "The problem statement is not verified yet.",
            }
      },
    },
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
  releases: [
    {
      id: "REL-01",
      deliverable: "P1.1 Design Brief & System Boundary Canvas",
      owner: "PL / DE",
    },
    {
      id: "REL-02",
      deliverable: "P1.2–P1.5 Life Phase, System & Reg Reqs",
      owner: "DE / AN",
    },
  ],
}
