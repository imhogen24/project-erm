import { picksOf } from "@imhogen/engine/fields/multi-pick"

import { allProblems, tableOf, type Gate, type GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { textIn } from "@/lib/proto-kit"
import { isRowStarted } from "@/lib/started-rows"
import {
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { POC_BUDGET_NOT_SET, totalWithin } from "@/lib/total-within"

import { rowStates, settledCheck, type RegisterTable } from "../settled-tables"
import { LEAST_CAPABILITIES } from "./eval-tables"
import { evaluationsOf, targetExitTrlOf } from "./eval-values"
import { inspections, NAMED_DOMAINS, PASS } from "./pre-trial-tables"
import { boundaries, criteria } from "./proof-tables"
import { architecture, parts } from "./rig-tables"
import { pocCostOf } from "./rig-values"
import {
  clearedText,
  inspectionProblem,
  inspectionStates,
  unsettledProblem,
} from "./trial-clearance"
import { CRITICAL, LEAST_TRIALS, MAJOR } from "./trial-tables"
import {
  failedPocTrials,
  pocIssuesOf,
  pocTrialsOf,
  startedCriteriaIds,
  trialsWithoutIssue,
} from "./trial-values"

// Every row of a table settled, as settledCheck has it, which names the rows also while
// too few are complete.
function eachSettled(
  table: RegisterTable,
  check: Pick<GateCheck, "id" | "check" | "screen" | "alsoScreens">
): GateCheck {
  const settled = settledCheck({ ...check, tables: [table] })

  return {
    ...settled,
    run: (work) => ({
      found: settled.run(work).found,
      ...unsettledProblem(
        table,
        rowStates(table, work.records[check.screen], work.records),
        "Not settled yet"
      ),
    }),
  }
}

export const scopeLocked = eachSettled(boundaries, {
  id: "CHK-01",
  check: "Scope locked",
  screen: PROOF_AND_BOUNDARY,
})

export const criteriaLocked = eachSettled(criteria, {
  id: "CHK-02",
  check: "Demonstration criteria locked",
  screen: PROOF_AND_BOUNDARY,
})

const subsystemsReady = eachSettled(architecture, {
  id: "CHK-03",
  check: "Rig architecture ready",
  screen: RIG_AND_BOM,
  alsoScreens: [PROOF_AND_BOUNDARY],
})

export const architectureReady: GateCheck = {
  ...subsystemsReady,
  needed: (limits) =>
    `${subsystemsReady.needed(limits)}, and every criterion shown by one`,
  run: (work) => {
    const { found, ...settled } = subsystemsReady.run(work)

    const shown = new Set(
      tableOf(work.records[RIG_AND_BOM], architecture.field.key).flatMap(
        (row) => picksOf(textIn(row, "criteria"))
      )
    )

    const notShown = tableOf(
      work.records[PROOF_AND_BOUNDARY],
      criteria.field.key
    ).flatMap((row) => {
      const id = textIn(row, "id")

      return isRowStarted(criteria.field, row) && !shown.has(id) ? [id] : []
    })

    return {
      found,
      ...allProblems(settled, namedProblem("No subsystem shows", notShown)),
    }
  },
}

export const partsProcured = eachSettled(parts, {
  id: "CHK-04",
  check: "Every part in the workshop",
  screen: RIG_AND_BOM,
})

export const costWithinCap = totalWithin({
  id: "CHK-05",
  check: "PoC cost within its budget cap",
  screen: RIG_AND_BOM,
  limit: "max_poc_budget",
  total: pocCostOf,
  empty: "No item has a cost yet.",
  called: "the cap",
  notSet: POC_BUDGET_NOT_SET,
  over: (total, by) => `The rig costs ${total}, ${by} over the PoC budget.`,
})

export const inspectionPassed: GateCheck = {
  id: "CHK-06",
  check: "Safety inspection passed",
  screen: PRE_TRIAL,
  limits: [],
  needed: () =>
    `At least ${inspections.least} inspections, all Cleared, and one for each of the ${NAMED_DOMAINS.length} named domains`,
  run: ({ records }) => ({
    found: clearedText(inspectionStates(records[PRE_TRIAL])),
    ...inspectionProblem(records[PRE_TRIAL]),
  }),
}

export const trialsReported: GateCheck = {
  id: "CHK-07",
  check: "Every trial reported",
  screen: TRIAL_LOG,
  alsoScreens: [PROOF_AND_BOUNDARY, PRE_TRIAL],
  limits: ["min_trial_runs"],
  needed: (limits) =>
    `At least ${limits.min_trial_runs ?? LEAST_TRIALS} trials, each complete and none Pending, and every criterion of P7.1 checked by at least one`,
  run: ({ records, limits }) => {
    const least = limits.min_trial_runs ?? LEAST_TRIALS
    const trials = pocTrialsOf(records)
    const reported = trials.filter(({ isReported }) => isReported)
    const missing = trials.filter(({ isReported }) => !isReported)

    const checked = new Set(trials.flatMap((trial) => trial.criteria))

    const unchecked = startedCriteriaIds(records[PROOF_AND_BOUNDARY]).filter(
      (id) => !checked.has(id)
    )

    return {
      found: `${reported.length} of ${trials.length}`,
      ...allProblems(
        trials.length < least
          ? { problem: `Only ${trials.length} of ${least} trials.` }
          : {},
        namedProblem(
          "Not reported",
          missing.map(({ id }) => id)
        ),
        namedProblem("Checked by no trial", unchecked)
      ),
    }
  },
}

export const trialsPassed: GateCheck = {
  id: "CHK-08",
  check: "Every trial passed",
  screen: TRIAL_LOG,
  alsoScreens: [PROOF_AND_BOUNDARY],
  limits: ["min_trial_runs"],
  mayStillFail: true,
  needed: () => "Every trial on Pass",
  run: ({ records, limits }) => {
    const least = limits.min_trial_runs ?? LEAST_TRIALS
    const trials = pocTrialsOf(records)
    const passed = trials.filter(({ result }) => result === PASS)
    const failed = trials.filter(({ result }) => result !== PASS)

    return {
      found: `${passed.length} of ${trials.length}`,
      ...allProblems(
        trials.length < least
          ? { problem: `Only ${trials.length} of ${least} trials.` }
          : {},
        namedProblem(
          "Not passed",
          failed.map(({ id }) => id)
        )
      ),
    }
  },
}

// Open issues that do not wait for a failed trial: none may be Major, Critical or about
// an inspection, and their count stays within the project's limit.
export const otherIssuesClosed: GateCheck = {
  id: "CHK-09",
  check: "Other issues closed",
  screen: TRIAL_LOG,
  alsoScreens: [PROOF_AND_BOUNDARY, RIG_AND_BOM, PRE_TRIAL],
  limits: ["max_open_poc_issues"],
  needed: (limits) => {
    const most = limits.max_open_poc_issues ?? 0

    return most === 0
      ? "Every issue that waits for no failed trial, closed"
      : `At most ${most} open (none Major, Critical or about an inspection)`
  },
  run: ({ records, limits }) => {
    const most = limits.max_open_poc_issues ?? 0

    const others = pocIssuesOf(records).filter(
      ({ waitsForTrial }) => !waitsForTrial
    )

    const open = others.filter(({ isClosed }) => !isClosed)

    const blocked = open.filter(
      ({ impact, namesInspection }) =>
        impact === MAJOR || impact === CRITICAL || namesInspection
    )

    return {
      found: others.length === 0 ? "None" : `${open.length} open`,
      ...allProblems(
        namedProblem(
          "Must be closed",
          blocked.map(({ id }) => id)
        ),
        open.length > most
          ? namedProblem(
              `${open.length} open, above the maximum of ${most}`,
              open.map(({ id }) => id)
            )
          : {}
      ),
    }
  },
}

export const failedTrialsRepaired: GateCheck = {
  id: "CHK-10",
  check: "Failed trials repaired",
  screen: TRIAL_LOG,
  alsoScreens: [PROOF_AND_BOUNDARY, RIG_AND_BOM, PRE_TRIAL],
  limits: [],
  mayStillFail: true,
  needed: () =>
    "An issue for every trial on Fail, and none waiting for a failed trial",
  run: ({ records }) => {
    const waiting = pocIssuesOf(records).filter(
      ({ waitsForTrial }) => waitsForTrial
    )

    return {
      found: `${waiting.length} open`,
      ...allProblems(
        namedProblem(
          "Not closed",
          waiting.map(({ id }) => id)
        ),
        namedProblem(
          "No issue for",
          trialsWithoutIssue(records).map(({ id }) => id)
        )
      ),
    }
  },
}

export const evaluationComplete: GateCheck = {
  id: "CHK-11",
  check: "Evaluation complete",
  screen: POC_EVAL,
  alsoScreens: [PROOF_AND_BOUNDARY, TRIAL_LOG],
  limits: [],
  needed: () =>
    `At least ${LEAST_CAPABILITIES} capabilities, each complete and on Verified? Yes`,
  run: ({ records, limits }) => {
    const evals = evaluationsOf(records, limits)
    const complete = evals.filter(({ isComplete }) => isComplete)
    const verified = evals.filter(({ isVerified }) => isVerified)
    const notVerified = evals.filter(({ isVerified }) => !isVerified)

    return {
      found: `${verified.length} of ${evals.length}`,
      ...allProblems(
        complete.length < LEAST_CAPABILITIES
          ? {
              problem: `Only ${complete.length} of ${LEAST_CAPABILITIES} capabilities are complete.`,
            }
          : {},
        complete.length === 0
          ? {}
          : namedProblem(
              "Not verified",
              notVerified.map(({ id }) => id)
            )
      ),
    }
  },
}

export const targetReadinessReached: GateCheck = {
  id: "CHK-12",
  check: "Target readiness reached",
  screen: POC_EVAL,
  alsoScreens: [PROOF_AND_BOUNDARY, TRIAL_LOG],
  limits: ["target_exit_trl"],
  mayStillFail: true,
  needed: (limits) => `Every Achieved TRL at least ${targetExitTrlOf(limits)}`,
  run: ({ records, limits }) => {
    const target = targetExitTrlOf(limits)
    const evals = evaluationsOf(records, limits)
    const reached = evals.filter(({ atTarget }) => atTarget)
    const short = evals.filter(({ atTarget }) => !atTarget)

    return {
      found: `${reached.length} of ${evals.length}`,
      ...allProblems(
        evals.length < LEAST_CAPABILITIES
          ? {
              problem: `Only ${evals.length} of ${LEAST_CAPABILITIES} capabilities.`,
            }
          : {},
        namedProblem(
          `Below TRL ${target}`,
          short.map(({ id }) => id)
        )
      ),
    }
  },
}

// Gate RG-7 at the end of P7 Proof of Concept (04G).
export const gate: Gate = {
  checks: [
    scopeLocked,
    criteriaLocked,
    architectureReady,
    partsProcured,
    costWithinCap,
    inspectionPassed,
    trialsReported,
    trialsPassed,
    otherIssuesClosed,
    failedTrialsRepaired,
    evaluationComplete,
    targetReadinessReached,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "P7.1 Breadboard Boundary & Demo Criteria (D080–D083)",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P7.2 Minimum Arch, PoC BOM & Schematic (D084–D087)",
      owner: "DE",
    },
    {
      id: "REL-03",
      deliverable: "P7.3 Pre-Trial Inspection & Safety Record",
      owner: "TE",
    },
    {
      id: "REL-04",
      deliverable: "P7.4 Controlled Trial Execution & Issue Log (D090–D092)",
      owner: "TE",
    },
    {
      id: "REL-05",
      deliverable:
        "P7.5 TRL 4 PoC Evaluation & Handoff Report (D093–D094), ready for the supervisor",
      owner: "DE",
    },
  ],
  signsFor: {
    DE: "Boundary, architecture, PoC BOM and evaluation",
    TE: "Safety inspection and trial logs",
    PL: "Budget cap and handoff to design",
  },
  failedTests: ({ records }) => failedPocTrials(records),
}
