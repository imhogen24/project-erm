import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf, type GateWork } from "@/lib/gate"
import { limitOf, NOT_SET, withUnit } from "@/lib/project-limits"
import {
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
} from "@/lib/tool-id"

import { statusOf } from "../summary-table"
import { evaluationsTable, LEAST_CAPABILITIES } from "./eval-tables"
import {
  atTargetText,
  averageTrlText,
  evaluationsOf,
  targetExitTrlOf,
} from "./eval-values"
import {
  architectureReady,
  costWithinCap,
  criteriaLocked,
  evaluationComplete,
  failedTrialsRepaired,
  inspectionPassed,
  otherIssuesClosed,
  partsProcured,
  scopeLocked,
  targetReadinessReached,
  trialsPassed,
  trialsReported,
} from "./gate"
import { inspections, PASS } from "./pre-trial-tables"
import { boundaries, criteria } from "./proof-tables"
import { proofValues } from "./proof-values"
import { architecture, parts } from "./rig-tables"
import { pocCostOf } from "./rig-values"
import { clearedText, inspectionStates } from "./trial-clearance"
import { LEAST_TRIALS } from "./trial-tables"
import { pocIssuesOf, pocTrialsOf } from "./trial-values"

// What the app works out on P7.5, including the four fixed lines of the executive summary.

const BUDGET = "max_poc_budget"

export function evalValues(payload: JsonObject, around: GateWork): JsonObject {
  const records: GateWork["records"] = { ...around.records, [POC_EVAL]: payload }
  const work: GateWork = { ...around, records }
  const { limits } = work

  const targetTrl = targetExitTrlOf(limits)
  const evals = evaluationsOf(records, limits)
  const averageTrl = averageTrlText(evals)
  const atTarget = atTargetText(evals)

  const proofTotals = proofValues(records[PROOF_AND_BOUNDARY] ?? {})
  const cost = pocCostOf(records[RIG_AND_BOM]) ?? 0
  const cap = limits[BUDGET]
  const pocCost = withUnit(limitOf(BUDGET), cost)
  const budgetCap = cap === null ? NOT_SET : withUnit(limitOf(BUDGET), cap)

  const inspectionsCleared = clearedText(inspectionStates(records[PRE_TRIAL]))
  const trials = pocTrialsOf(records)
  const passedCount = trials.filter(({ result }) => result === PASS).length
  const trialsPassedText = `${passedCount} of ${trials.length}`
  const issues = pocIssuesOf(records)
  const openIssues = issues.filter(({ isClosed }) => !isClosed).length

  const minTrials = limits.min_trial_runs ?? LEAST_TRIALS
  const maxOpen = limits.max_open_poc_issues ?? 0

  return {
    [evaluationsTable.key]: tableOf(payload, evaluationsTable.key).map(() => ({
      targetTrl: String(targetTrl),
    })),
    averageTrl,
    atTarget,
    summary: [
      {
        outcome: `${String(proofTotals[boundaries.count.key])} boundaries locked, creep flags ${String(proofTotals.creepFlags)}, ${String(proofTotals[criteria.count.key])} criteria locked`,
        target: `At least ${boundaries.least} boundaries locked, 0 creep flags, ${criteria.least} criteria locked`,
        status: statusOf(work, scopeLocked, criteriaLocked),
      },
      {
        outcome:
          cap === null ? `${pocCost} (cap not set)` : `${pocCost} of ${budgetCap}`,
        target:
          cap === null
            ? `${architecture.least} subsystems ready, ${parts.least} items procured, budget cap set`
            : `${architecture.least} subsystems ready, ${parts.least} items procured, at most ${budgetCap}`,
        status: statusOf(work, architectureReady, partsProcured, costWithinCap),
      },
      {
        outcome: `${inspectionsCleared} inspections cleared, ${trialsPassedText} trials passed, open issues ${openIssues}`,
        target: `At least ${inspections.least} inspections cleared, every trial passed (at least ${minTrials}), at most ${maxOpen} open issues`,
        status: statusOf(
          work,
          inspectionPassed,
          trialsReported,
          trialsPassed,
          otherIssuesClosed,
          failedTrialsRepaired
        ),
      },
      {
        outcome: `Average TRL ${averageTrl}, ${atTarget} at target`,
        target: `At least ${LEAST_CAPABILITIES} capabilities verified, all at TRL ${targetTrl}`,
        status: statusOf(work, evaluationComplete, targetReadinessReached),
      },
    ],
  }
}
