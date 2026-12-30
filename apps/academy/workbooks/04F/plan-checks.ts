import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf, type GateCheck, type GateWork } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { wordOf } from "@/lib/states"
import { PLAN_COMPLETE, testPlanProblems } from "@/lib/test-plan"
import { DOE_PLAN } from "@/lib/tool-id"

import { leastOf, rowStates } from "../settled-tables"
import {
  derived,
  factors,
  hypotheses,
  measures,
  RESPONSE,
  runs,
  textOf,
} from "./doe-tables"
import { plannedRuns, planTotals, runsJudgedIn } from "./doe-values"

// The two checks on P6.1. The sheet has no IDs for them.

const tables = [factors, measures, derived, hypotheses, runs]

const LEAST_JUDGED = 2

const replicatesText = (count: number) =>
  `${count} ${count === 1 ? "replicate" : "replicates"}`

const wrong = (problem: string): ReturnType<typeof namedProblem> => ({
  problem,
})

type States = { id: string; isFinished: boolean }[]

// A run is finished once its levels are typed too.
const statesOf = (
  table: (typeof tables)[number],
  payload: JsonObject | undefined
): States => (table === runs ? plannedRuns(payload) : rowStates(table, payload))

// The first thing that keeps the plan from being complete.
function whyIncomplete({
  records,
  limits,
}: GateWork): ReturnType<typeof namedProblem> {
  const payload = records[DOE_PLAN]

  const each = tables.map((table) => ({
    plural: table.plural,
    least: leastOf(table, limits),
    states: statesOf(table, payload),
  }))

  for (const { plural, least, states } of each) {
    const finished = states.filter(({ isFinished }) => isFinished).length

    if (finished < least) {
      return wrong(`Only ${finished} of ${least} ${plural} are complete.`)
    }
  }

  const open = namedProblem(
    "Not complete yet",
    each.flatMap(({ states }) =>
      states.flatMap(({ id, isFinished }) => (isFinished ? [] : [id]))
    )
  )

  if (open.problem) {
    return open
  }

  if (
    !tableOf(payload, measures.field.key).some(
      (row) => textOf(row, "role") === RESPONSE
    )
  ) {
    return wrong("Add a response.")
  }

  const few = namedProblem(
    "Too few replicates",
    plannedRuns(payload).flatMap(({ id, replicates = 0 }) =>
      replicates < (limits.min_replicates ?? 1) ? [id] : []
    )
  )

  const runsJudged = runsJudgedIn(payload)

  return few.problem
    ? few
    : namedProblem(
        `Judged on fewer than ${LEAST_JUDGED} runs`,
        tableOf(payload, hypotheses.field.key).flatMap((row) =>
          runsJudged(row).length < LEAST_JUDGED ? [textOf(row, "id")] : []
        )
      )
}

export const planComplete: GateCheck = {
  id: PLAN_COMPLETE,
  check: "Test plan complete",
  screen: DOE_PLAN,
  limits: ["min_doe_runs", "min_replicates"],
  needed: (limits) =>
    `At least ${factors.least} factors, ${measures.least} responses and controls, ${hypotheses.least} hypotheses and ${leastOf(runs, limits)} runs with ${replicatesText(limits.min_replicates ?? 1)} each`,
  run: (work) => {
    const payload = work.records[DOE_PLAN]
    const totals = planTotals(payload)

    const finished = statesOf(hypotheses, payload).filter(
      ({ isFinished }) => isFinished
    ).length

    return {
      found: `${finished} hypotheses, ${totals.runs} runs, ${totals.replicates} replicates`,
      ...whyIncomplete(work),
    }
  },
}

export const planApproved: GateCheck = {
  id: "CHK-02",
  check: "Test plan approved by the supervisor",
  screen: DOE_PLAN,
  limits: [],
  needed: () => "Approved as the plan is now",
  run: ({ testPlan = "not_asked" }) => ({
    found: wordOf("test_plan", testPlan),
    ...(testPlan !== "approved" && { problem: testPlanProblems[testPlan] }),
  }),
}
