import {
  amountOf,
  rowFilledText,
} from "@imhogen/engine/fields/computed-columns"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { unplannedCycles } from "@/lib/cycle-plan"
import type { Gate, GateCheck, GateWork } from "@/lib/gate"
import {
  limitOf,
  NOT_SET,
  rounded,
  withUnit,
  type LimitKey,
} from "@/lib/project-limits"

import {
  activityColumns,
  boundaryRows,
  briefTexts,
  cycles,
  DONE,
  lifePhases,
  LOCKED,
  operatorColumns,
  stakeholderClasses,
  statusKeyOf,
  teamSteps,
  VERIFIED,
} from "./fixed-rows"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  PLAN_AND_STRATEGY,
} from "@/lib/tool-id"

const MOST_NAMED = 5

const listed = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const tableOf = (payload: JsonObject | undefined, key: string) =>
  listed.parse(payload?.[key])

// "Not verified yet: Gap Identified, 2. Buyer / Sponsor." It names five at most,
// then how many more there are, and each once.
function problemOf(says: string, missing: readonly string[]) {
  const names = [...new Set(missing)]
  const more = names.length - MOST_NAMED
  const named = names.slice(0, MOST_NAMED).join(", ")

  return names.length === 0
    ? {}
    : { problem: `${says}: ${named}${more > 0 ? ` and ${more} more` : ""}.` }
}

const outOf = (missing: readonly string[], all: number) =>
  `${all - missing.length} of ${all}`

// The names of the fixed rows whose cell does not hold the answer.
const rowsWithout = (
  payload: JsonObject | undefined,
  table: string,
  names: readonly string[],
  passes: (row: JsonObject) => boolean
) => {
  const rows = tableOf(payload, table)

  return names.filter((_, index) => !passes(rows[index] ?? {}))
}

const BRIEF_ITEMS =
  briefTexts.length + stakeholderClasses.length + boundaryRows.length

const LIFE_PHASE_ROWS = lifePhases.length * 2

const briefVerified: GateCheck = {
  id: "G-1.1",
  check: "Design brief and 6 stakeholder classes verified",
  screen: DESIGN_BRIEF,
  limits: [],
  needed: () => outOf([], BRIEF_ITEMS),
  run: ({ records }) => {
    const brief = records[DESIGN_BRIEF]

    const missing = [
      ...briefTexts.flatMap(({ key, label }) =>
        brief?.[statusKeyOf(key)] === VERIFIED ? [] : [label]
      ),
      ...rowsWithout(
        brief,
        "stakeholders",
        stakeholderClasses,
        ({ verified }) => verified === "Yes"
      ),
      ...rowsWithout(
        brief,
        "boundary",
        boundaryRows.map(({ dimension }) => dimension),
        ({ status }) => status === LOCKED
      ),
    ]

    return {
      found: outOf(missing, BRIEF_ITEMS),
      ...problemOf("Not verified yet", missing),
    }
  },
}

const lifePhasesMapped: GateCheck = {
  id: "G-1.2",
  check: "All 10 life phases mapped",
  screen: LIFE_PHASE_ANALYSIS,
  limits: [],
  needed: () => outOf([], LIFE_PHASE_ROWS),
  run: ({ records }) => {
    const missing = [
      { table: "activities", columns: activityColumns },
      { table: "operators", columns: operatorColumns },
    ].flatMap(({ table, columns }) => {
      const rule = {
        rowFilled: columns.map(({ key }) => key),
        says: "Yes",
        otherwise: "No",
      }

      return rowsWithout(
        records[LIFE_PHASE_ANALYSIS],
        table,
        lifePhases,
        (row) => rowFilledText(rule, row) === rule.says
      )
    })

    return {
      found: outOf(missing, LIFE_PHASE_ROWS),
      ...problemOf("Not mapped yet", missing),
    }
  },
}

const workPlanFound = (steps: readonly string[], weeks: readonly string[]) =>
  `${outOf(steps, teamSteps.length)} steps, ${outOf(weeks, cycles.length)} cycles`

const workPlanReady: GateCheck = {
  id: "G-1.5",
  check: "Work plan ready",
  screen: PLAN_AND_STRATEGY,
  alsoScreen: CYCLE_PLAN,
  limits: [],
  needed: () => workPlanFound([], []),
  run: ({ records }) => {
    const steps = rowsWithout(
      records[PLAN_AND_STRATEGY],
      "steps",
      teamSteps.map(({ step, process }) => `${step} ${process}`),
      ({ status }) => status === DONE
    )

    const weeks = unplannedCycles(records[CYCLE_PLAN])

    return {
      found: workPlanFound(steps, weeks),
      ...problemOf("Not done yet", [...steps, ...weeks]),
    }
  },
}

// The gate AG-1 at the end of P1, from the tab AG-1 Gate Sign-Off of 02A, as
// production has it until all the workbook's screens are built.
export const gate: Gate = {
  checks: [],
  releases: [],
  signsFor: {
    PL: "Completeness and cycle plan",
    DE: "Life phases, requirements and specification",
    AN: "Environmental and regulatory limits",
  },
}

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

// The checks and the release list of the screens that are built so far, for
// development and tests.
export const unfinishedGate: Gate = {
  ...gate,
  checks: [
    briefVerified,
    lifePhasesMapped,
    workPlanReady,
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
    {
      id: "REL-04",
      deliverable: "P2.1–P2.2 Strategy & CATK1–5 Cycle Plan",
      owner: "PL",
    },
  ],
}
