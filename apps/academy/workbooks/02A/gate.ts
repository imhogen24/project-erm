import { rowFilledText } from "@imhogen/engine/fields/computed-columns"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { unplannedCycles } from "@/lib/cycle-plan"
import { isComplete } from "@/lib/spec-totals"
import { tableOf, type Gate, type GateCheck } from "@/lib/gate"

import {
  activityColumns,
  boundaryRows,
  briefTexts,
  CLOSED,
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
  ENV_REG_REQS,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
} from "@/lib/tool-id"

const MOST_NAMED = 5

const text = z.string().catch("")

// "Not verified yet: Gap Identified, 2. Buyer / Sponsor." It names five at most,
// then how many more there are, and each once.
function problemOf(
  says: string,
  missing: readonly string[]
): { problem?: string } {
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

// The IDs of the rows that do not pass.
const idsWithout = (
  rows: readonly JsonObject[],
  passes: (row: JsonObject) => boolean
) => rows.flatMap((row) => (passes(row) ? [] : [text.parse(row.id)]))

const specificationComplete: GateCheck = {
  id: "G-1.3",
  check: "Zero TBD / missing values in the specification",
  screen: MASTER_SPEC,
  limits: [],
  needed: () => "0",
  run: ({ records }) => {
    const specifications = tableOf(records[MASTER_SPEC], "specifications")
    const gaps = idsWithout(specifications, isComplete)

    return {
      found: String(gaps.length),
      ...(specifications.length === 0
        ? { problem: "No specifications are filled in yet." }
        : problemOf("Incomplete", gaps)),
    }
  },
}

const conflictsSettled: GateCheck = {
  id: "G-1.4",
  check: "Zero open requirement conflicts",
  screen: MASTER_SPEC,
  limits: [],
  needed: () => "0",
  run: ({ records }) => {
    const conflicts = tableOf(records[MASTER_SPEC], "conflicts")

    const open = idsWithout(
      conflicts,
      ({ status, verified }) => status === CLOSED && verified === "Yes"
    )

    return {
      found: String(open.length),
      ...(conflicts.length === 0
        ? { problem: "No conflicts are filled in yet." }
        : problemOf("Not settled", open)),
    }
  },
}

// The first life phase, planning and design, is the team's own work and may have
// no requirement.
const coveredPhases = lifePhases.slice(1)

const requirementsVerified: GateCheck = {
  id: "G-1.6",
  check: "Requirements verified, and every life phase covered",
  screen: LIFE_PHASE_REQS,
  alsoScreens: [SYSTEM_REQS, ENV_REG_REQS],
  limits: [],
  needed: () => "All verified",
  run: ({ records }) => {
    const ofPhases = tableOf(records[LIFE_PHASE_REQS], "requirements")

    const all = [
      ...ofPhases,
      ...tableOf(records[SYSTEM_REQS], "requirements"),
      ...tableOf(records[ENV_REG_REQS], "requirements"),
    ]

    const open = idsWithout(all, ({ status }) => status === VERIFIED)

    const uncovered = coveredPhases.filter(
      (phase) => !ofPhases.some(({ lifePhase }) => lifePhase === phase)
    )

    const problems = [
      problemOf("Not verified", open),
      problemOf("No requirement for", uncovered),
    ].flatMap(({ problem }) => problem ?? [])

    return {
      found: outOf(open, all.length),
      ...(problems.length > 0 && { problem: problems.join(" ") }),
    }
  },
}

const workPlanFound = (steps: readonly string[], weeks: readonly string[]) =>
  `${outOf(steps, teamSteps.length)} steps, ${outOf(weeks, cycles.length)} cycles`

const workPlanReady: GateCheck = {
  id: "G-1.5",
  check: "Work plan ready",
  screen: PLAN_AND_STRATEGY,
  alsoScreens: [CYCLE_PLAN],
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

// The gate AG-1 at the end of P1, from the tab AG-1 Gate Sign-Off of 02A. G-1.6 is
// not in its table, but the tabs of the requirements ask for both.
export const gate: Gate = {
  checks: [
    briefVerified,
    lifePhasesMapped,
    specificationComplete,
    conflictsSettled,
    workPlanReady,
    requirementsVerified,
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
      id: "REL-03",
      deliverable: "P1.6 Master Design Specification",
      owner: "PL / DE",
    },
    {
      id: "REL-04",
      deliverable: "P2.1–P2.2 Strategy & CATK1–5 Cycle Plan",
      owner: "PL",
    },
  ],
  signsFor: {
    PL: "Completeness and cycle plan",
    DE: "Life phases, requirements and specification",
    AN: "Environmental and regulatory limits",
  },
}
