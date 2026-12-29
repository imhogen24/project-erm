import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import type { Workbook } from "@/db/workbook-list"
import type { ApprovedPhaseWork, LastPhaseApproved } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { startingLimits, type LimitsNow } from "@/lib/project-limits"

// What every screen of a last phase that audits the earlier phases has in common: how an
// approved phase stands, what one audit comes to, and what is wrong with a team's answer
// to it. Pure functions. Which links are broken and which points are open is each route's
// own (lib/parity-index.ts, lib/tag-parity.ts).

export const VERIFIED = "Verified"

export const VERIFIED_THESIS_ONLY = "Verified, thesis only"

export const CHANGE_TO_CHECK = "Change to check"

export const BEING_CHANGED = "Being changed"

export const PENDING = "Pending"

export const PASS = "Pass"

export const FAIL = "Fail"

export const NONE = "None"

export const PARITY_NOT_VERIFIED = "Not verified yet"

export const REPAIR_LINK_FIRST =
  "A link is broken. Change the phase that holds it first."

export const SAY_WHAT_MUST_BE_DONE = "Say what must be done."

// ---- What an audit reads ----

export const hasAnswers = (
  payload: JsonObject | undefined
): payload is JsonObject =>
  payload !== undefined && Object.keys(payload).length > 0

// The limits kept with the approval of a phase, never those of the project now.
export const keptLimitsOf = (
  approvedWork: LastPhaseApproved | undefined,
  workbook: Workbook
): LimitsNow =>
  approvedWork?.phases.find((phase) => phase.workbook === workbook)?.limits ??
  startingLimits

// ---- How an earlier phase stands ----

export type PhaseStatus =
  | typeof VERIFIED
  | typeof VERIFIED_THESIS_ONLY
  | typeof CHANGE_TO_CHECK
  | typeof BEING_CHANGED

export type PhaseStanding = { status: PhaseStatus; isVerified: boolean }

export function phaseStatusOf(
  phase:
    | Pick<ApprovedPhaseWork, "state" | "isThesisOnly" | "hasOpenMark">
    | undefined
): PhaseStanding {
  if (
    !phase ||
    (phase.state !== "approved" && phase.state !== "approved_thesis_only")
  ) {
    return { status: BEING_CHANGED, isVerified: false }
  }

  if (phase.hasOpenMark) {
    return { status: CHANGE_TO_CHECK, isVerified: false }
  }

  if (phase.isThesisOnly || phase.state === "approved_thesis_only") {
    return { status: VERIFIED_THESIS_ONLY, isVerified: true }
  }

  return { status: VERIFIED, isVerified: true }
}

// ---- One audit ----

export type AuditOutcome = typeof PASS | typeof PENDING | typeof FAIL

export type AuditFindings = {
  brokenCount: number
  brokenLinks: string
  openPointIds: string[]
  openPoints: string
}

// An audit with what the team answered to what was found.
export type JudgedAudit = AuditFindings & {
  check: string
  explanation: string
  // The open points the explanation does not name.
  missingOpenPoints: string[]
  result: AuditOutcome
}

export const joinSentences = (sentences: readonly (string | undefined)[]) => {
  const present = sentences.filter((each): each is string => Boolean(each))

  return present.length > 0 ? present.join(" ") : NONE
}

// What one row names: the row's ID, and the IDs in its picks.
export type Naming = { id: string; names: readonly string[] }

export const namedBy = (what: string, by: string) => `${what}, named by ${by}`

// Which of `ids` nobody in `naming` names.
export const unnamed = (
  ids: readonly string[],
  naming: readonly { names: readonly string[] }[]
) => {
  const named = new Set(naming.flatMap(({ names }) => names))

  return ids.filter((id) => !named.has(id))
}

// An open point: its ID, and what the sentence says of it.
export type OpenPoint = { id: string; text?: string }

export const openPoints = (ids: readonly string[]): OpenPoint[] =>
  ids.map((id) => ({ id }))

// Broken links name five at most. Open points name all, as the team must write each ID.
export function findingsOf(
  broken: {
    named?: readonly [says: string, items: string[]][]
    failed?: string[]
  },
  open: readonly [says: string, points: OpenPoint[]][] = []
): AuditFindings {
  const { named = [], failed = [] } = broken

  return {
    brokenCount:
      named.reduce((sum, [, items]) => sum + new Set(items).size, 0) +
      failed.length,
    brokenLinks: joinSentences([
      ...named.map(([says, items]) => namedProblem(says, items).problem),
      ...failed,
    ]),
    openPointIds: [
      ...new Set(open.flatMap(([, points]) => points.map(({ id }) => id))),
    ],
    openPoints: joinSentences(
      open.map(([says, points]) =>
        points.length === 0
          ? undefined
          : `${says}: ${points.map(({ id, text }) => text ?? id).join(", ")}.`
      )
    ),
  }
}

// An ID counts in an explanation only as a whole word: MM-10 is not MM-1.
export function mentionsId(text: string, id: string): boolean {
  if (id === "" || text === "") {
    return false
  }

  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

  return new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`).test(text)
}

export function auditResultOf({
  brokenCount,
  check,
  missingOpenPoints,
}: {
  brokenCount: number
  check: string
  missingOpenPoints: readonly string[]
}): AuditOutcome {
  if (brokenCount > 0) {
    return FAIL
  }

  if (check === FAIL) {
    return FAIL
  }

  if (check !== PASS) {
    return PENDING
  }

  return missingOpenPoints.length > 0 ? PENDING : PASS
}

export function judgedAudit(
  findings: AuditFindings,
  { check, explanation }: { check: string; explanation: string }
): JudgedAudit {
  const missingOpenPoints = findings.openPointIds.filter(
    (point) => !mentionsId(explanation, point)
  )

  return {
    check,
    explanation,
    ...findings,
    missingOpenPoints,
    result: auditResultOf({
      brokenCount: findings.brokenCount,
      check,
      missingOpenPoints,
    }),
  }
}

// What is wrong with the answers to an audit, each at its cell.
export function auditProblems(
  { check, explanation, brokenCount, missingOpenPoints }: JudgedAudit,
  { field, row }: { field: string; row: number }
): FieldError[] {
  const errors: FieldError[] = []

  if (check === PASS && brokenCount > 0) {
    errors.push({ field, row, column: "check", message: REPAIR_LINK_FIRST })
  }

  if (check === PASS && missingOpenPoints.length > 0) {
    errors.push({
      field,
      row,
      column: "explanation",
      message: namedProblem(
        "Say something about each open point by its ID",
        missingOpenPoints
      ).problem!,
    })
  }

  if (check === FAIL && explanation === "") {
    errors.push({
      field,
      row,
      column: "explanation",
      message: SAY_WHAT_MUST_BE_DONE,
    })
  }

  return errors
}
