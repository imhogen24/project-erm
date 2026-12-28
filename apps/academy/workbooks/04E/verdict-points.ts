import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { counted } from "@/lib/process-map"
import {
  limitOf,
  numberText,
  rounded,
  withUnit,
} from "@/lib/project-limits"
import {
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"

import { leastOf, OPEN, rowStates } from "../settled-tables"
import { FAILED, PASSED } from "../summary-table"
import {
  approachCosts,
  averageLevels,
  capacityOf,
  countOf,
  decimalText,
  figureText,
  gapOf,
  gateText,
  isBlocker,
  NEVER,
  NOTHING,
  onlyApproach,
} from "./feasibility"
import {
  approaches,
  CONDITIONAL,
  MET,
  PRIMARY,
  requirements,
  UNVERIFIED,
} from "./requirement-tables"
import { isCriticalRisk, risks, scoreOf } from "./risk-tables"
import { gaps, subsystems } from "./subsystem-tables"
import { FAIL, PASS, readiness } from "./trade-tables"
import {
  CONDITIONALLY_FEASIBLE,
  FEASIBLE,
  NOT_FEASIBLE,
  TOO_LITTLE_EVIDENCE,
} from "./verdicts"

// The risk totals and the five feasibility points of P5.4. The summary table on P5.4
// and CHK-05 on the phase page both read these, so they never disagree.

const NOT_COMPLETE = "Not complete yet."

const SIM_ONLY = "Sim Only"

const DEFAULT_MIN_TRL = 4.5

const DEFAULT_MAX_PAYBACK = 2

const written = z.string().catch("")

const shownOr = (value: number | undefined) =>
  value === undefined ? NOTHING : String(value)

export type FeasibilityPoint = {
  section: string
  outcome: string
  target: string
  status: typeof PASSED | typeof FAILED
  reason?: string
}

// The highest scores of finished risks, and all rows that are critical open.
export function riskTotals(
  payload: JsonObject | undefined,
  records: GateWork["records"] = {}
) {
  const rows = tableOf(payload, risks.field.key)
  const states = rowStates(risks, payload, records)

  const finished = rows.filter((_, index) => states[index]!.isFinished)

  const highestOf = (
    severity: "initS" | "postS",
    likelihood: "initL" | "postL"
  ) =>
    finished.length === 0
      ? undefined
      : Math.max(...finished.map((row) => scoreOf(row, severity, likelihood)!))

  const criticalRows = rows.flatMap((row, index) =>
    isCriticalRisk(row) ? [{ id: states[index]!.id }] : []
  )

  return {
    highestInitial: highestOf("initS", "initL"),
    highestResidual: highestOf("postS", "postL"),
    criticalCount: criticalRows.length,
    criticalIds: criticalRows.flatMap(({ id }) => (id ? [id] : [])),
  }
}

function pointOf(
  section: string,
  outcome: string,
  target: string,
  reason: string | undefined
): FeasibilityPoint {
  return {
    section,
    outcome,
    target,
    status: reason === undefined ? PASSED : FAILED,
    ...(reason !== undefined && { reason }),
  }
}

function requirementsPoint({ records, limits }: GateWork): FeasibilityPoint {
  const payload = records[REQS_AND_CONSTRAINTS]
  const rows = tableOf(payload, requirements.field.key)
  const states = rowStates(requirements, payload)
  const least = leastOf(requirements, limits)

  const met = countOf(
    requirements,
    payload,
    ({ status }) => status === MET || status === CONDITIONAL
  )

  const blockers = rows.flatMap((row, index) =>
    isBlocker(row) ? [states[index]!.id] : []
  )

  const unverified = rows.flatMap((row, index) =>
    row.status === UNVERIFIED ? [states[index]!.id] : []
  )

  const isComplete =
    states.length >= least && states.every(({ isFinished }) => isFinished)

  const reason = !isComplete
    ? NOT_COMPLETE
    : (namedProblem("Blockers open", blockers).problem ??
      namedProblem("Not verified yet", unverified).problem)

  return pointOf(
    "Requirements",
    `${met} met or conditional, ${counted(blockers.length, "blocker")}`,
    `At least ${least} met or conditional, 0 blockers, none unverified`,
    reason
  )
}

function subsystemsPoint({ records, limits }: GateWork): FeasibilityPoint {
  const payload = records[SUBSYSTEMS_AND_TRL]
  const subRows = tableOf(payload, subsystems.field.key)
  const subStates = rowStates(subsystems, payload)
  const gapRows = tableOf(payload, gaps.field.key)
  const gapStates = rowStates(gaps, payload)
  const average = averageLevels(payload)
  const minSubsystems = leastOf(subsystems, limits)
  const minTrl = limits.min_average_trl ?? DEFAULT_MIN_TRL

  const withGap = subRows.filter(
    (row, index) => subStates[index]!.isFinished && (gapOf(row) ?? 0) > 0
  ).length

  const current = average.current

  const isComplete =
    subStates.length >= minSubsystems &&
    subStates.every(({ isFinished }) => isFinished) &&
    gapStates.length >= gaps.least &&
    gapStates.every(({ isFinished }) => isFinished) &&
    current !== undefined

  const simOnly = subRows.flatMap((row, index) =>
    (gapOf(row) ?? 0) > 0 && row.path === SIM_ONLY ? [subStates[index]!.id] : []
  )

  const openGaps = gapRows.flatMap((row, index) =>
    row.status === OPEN ? [gapStates[index]!.id] : []
  )

  const reason =
    !isComplete || current === undefined
      ? NOT_COMPLETE
      : rounded(current) < rounded(minTrl)
        ? `The average TRL is ${decimalText(current)}. It must be at least ${decimalText(minTrl)}.`
        : (namedProblem("Pick a test or a bought part for", simOnly).problem ??
          namedProblem("Open gaps", openGaps).problem)

  return pointOf(
    "Subsystems & TRL",
    `Average TRL ${average.current === undefined ? NOTHING : decimalText(average.current)}, ${counted(withGap, "gap")} to close`,
    `Average TRL at least ${decimalText(minTrl)}, every gap has a test or bought part, 0 open gaps`,
    reason
  )
}

function costPoint(work: GateWork): FeasibilityPoint {
  const { records, limits } = work
  const reqs = records[REQS_AND_CONSTRAINTS]
  const study = records[TRADE_STUDY_AND_SUPPLY]
  const appStates = rowStates(approaches, reqs)
  const primaryRow = onlyApproach(reqs, PRIMARY)
  const primaryId = written.parse(primaryRow?.id).trim()
  const each = approachCosts(work, study)

  const primary = primaryId
    ? each.find(({ id }) => id === primaryId)
    : undefined

  const ceiling = limits.capex_ceiling
  const maxPayback = limits.max_payback_years ?? DEFAULT_MAX_PAYBACK

  const outcome = !primary
    ? NOTHING
    : `${primary.id}: ${primary.capex === undefined ? NOTHING : `GHS ${figureText(primary.capex)}`}, ${
        primary.payback === undefined
          ? NOTHING
          : primary.payback === NEVER
            ? NEVER
            : `${decimalText(primary.payback)} years`
      }`

  const target = `${
    ceiling === null
      ? "CAPEX ceiling set"
      : `CAPEX at most ${withUnit(limitOf("capex_ceiling"), ceiling)}`
  }, payback at most ${withUnit(limitOf("max_payback_years"), maxPayback)}`

  const payback = primary?.payback

  const isComplete =
    appStates.length >= approaches.least &&
    appStates.every(({ isFinished }) => isFinished) &&
    capacityOf(study) !== undefined &&
    each.length > 0 &&
    each.every(({ fuel }) => fuel !== undefined) &&
    primary !== undefined &&
    primary.capex !== undefined &&
    payback !== undefined

  const reason =
    !isComplete || primary === undefined || payback === undefined
      ? NOT_COMPLETE
      : ceiling === null
        ? "The CAPEX ceiling is not set. Ask your supervisor to set it."
        : primary.delta !== undefined && primary.delta > 0
          ? `${primary.id} costs GHS ${figureText(primary.delta)} more than the ceiling.`
          : payback === NEVER
            ? `${primary.id} saves nothing, so it never pays back.`
            : rounded(payback) > rounded(maxPayback)
              ? `${primary.id} pays back in ${decimalText(payback)} years. The most is ${numberText(maxPayback)}.`
              : undefined

  return pointOf("Cost & Payback", outcome, target, reason)
}

function readinessPoint({ records }: GateWork): FeasibilityPoint {
  const study = records[TRADE_STUDY_AND_SUPPLY]
  const rows = tableOf(study, readiness.field.key)
  const states = rowStates(readiness, study)
  const passed = countOf(readiness, study, (row) => gateText(row) === PASS)

  const isComplete =
    states.length >= readiness.least &&
    states.every(({ isFinished }) => isFinished)

  const failed = rows.flatMap((row, index) =>
    gateText(row) === FAIL ? [states[index]!.id] : []
  )

  const reason = !isComplete
    ? NOT_COMPLETE
    : namedProblem("Not ready", failed).problem

  return pointOf(
    "Local Readiness",
    `${passed} passed`,
    `At least ${readiness.least} rows, all passed`,
    reason
  )
}

function risksPoint({ records }: GateWork): FeasibilityPoint {
  const payload = records[RISK_AND_GO_NO_GO]
  const states = rowStates(risks, payload, records)

  const { highestResidual, criticalCount, criticalIds } = riskTotals(
    payload,
    records
  )

  const isComplete =
    states.length >= risks.least && states.every(({ isFinished }) => isFinished)

  const reason = !isComplete
    ? NOT_COMPLETE
    : namedProblem("Critical risks open", criticalIds).problem

  return pointOf(
    "Risks",
    `Highest residual ${shownOr(highestResidual)}, ${criticalCount} critical`,
    `At least ${risks.least} risks, 0 critical open`,
    reason
  )
}

// The five points in the order of the summary table on P5.4.
export const feasibilityPoints = (work: GateWork): FeasibilityPoint[] => [
  requirementsPoint(work),
  subsystemsPoint(work),
  costPoint(work),
  readinessPoint(work),
  risksPoint(work),
]

// Requirement and readiness rows still on Conditional, in screen order.
export function conditionalIds({ records }: GateWork): string[] {
  const pick = (payload: JsonObject | undefined, key: string) =>
    tableOf(payload, key).flatMap((row) =>
      row.status === CONDITIONAL ? [written.parse(row.id)] : []
    )

  return [
    ...pick(records[REQS_AND_CONSTRAINTS], requirements.field.key),
    ...pick(records[TRADE_STUDY_AND_SUPPLY], readiness.field.key),
  ]
}

export function downstreamScopeOf(verdict: string | undefined): string {
  switch (verdict) {
    case FEASIBLE:
    case CONDITIONALLY_FEASIBLE:
      return "P6, then P7"
    case NOT_FEASIBLE:
      return "Thesis only"
    case TOO_LITTLE_EVIDENCE:
      return "P6, or thesis only when time or budget is used up"
    default:
      return NOTHING
  }
}

// What the app fills in on P5.4 as it is typed. `around` holds P5.1 to P5.3 as saved
// and the project's limits.
export function riskAndDecisionValues(
  payload: JsonObject,
  around: GateWork
): JsonObject {
  const records = { ...around.records, [RISK_AND_GO_NO_GO]: payload }
  const totals = riskTotals(payload, records)

  return {
    [risks.field.key]: tableOf(payload, risks.field.key).map((row) => ({
      ...row,
      initScore: shownOr(scoreOf(row, "initS", "initL")),
      residScore: shownOr(scoreOf(row, "postS", "postL")),
    })),
    highestInitialScore: shownOr(totals.highestInitial),
    highestResidualScore: shownOr(totals.highestResidual),
    criticalRisksOpen: String(totals.criticalCount),
    summary: feasibilityPoints({ ...around, records }).map(
      ({ outcome, target, status }) => ({ outcome, target, status })
    ),
    downstreamScope: downstreamScopeOf(written.parse(payload.verdict)),
  }
}
