import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import {
  estimateWithin,
  hoursIn,
  hoursProblems,
  isCompared,
  overText,
  totalsOfHours,
  varianceOf,
  withinText,
  type ComparedHours,
  type Hours,
} from "@/lib/closing-hours"
import { plannedHours } from "@/lib/cycle-plan"
import {
  tableOf,
  type GateCheck,
  type GateUse,
  type GateWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { areAllPhasesVerified } from "@/lib/parity-index"
import { CYCLE_PLAN, PORTFOLIO_LOCK } from "@/lib/tool-id"
import {
  CHECKLIST_ROWS,
  DIFFICULTIES,
  checklistTable,
  hoursTable,
} from "@/workbooks/02G/lock-tables"
import { DELIVERABLE_PHASES } from "@/workbooks/02G/parity-tables"
import {
  AT_APPROVAL,
  DONE,
  OPEN,
  OPTIONAL,
  type ChecklistStatus,
} from "@/workbooks/closing-tables"

// The sums and rules of 02G-P7.3, for its page as it is typed, the server and the checks
// of its phase.

type Approved = Pick<GateWork, "approvedWork">

const NOTHING = "-"

// What a link in place of a file is told, as the file cell says it of another kind of
// file. A link does not stay with the project.
export const NOT_A_PDF = "Upload a PDF file."

const MOST_VARIANCE = 15

export const WITHIN = withinText(MOST_VARIANCE)

export const OVER = overText(MOST_VARIANCE)

// ---- 1. The closing checklist ----

const text = z.string().catch("")

const hasSlides = (values: JsonObject) =>
  fileIdOf(text.parse(values.slides)) !== undefined

export function checklistOf(
  values: JsonObject,
  approvedWork: LastPhaseApproved | undefined
): ChecklistStatus[] {
  const isFinished = approvedWork?.isFinished === true

  return CHECKLIST_ROWS.map(({ id }) => {
    if (id === "ARC-05") {
      return OPTIONAL
    }

    if (isFinished) {
      return DONE
    }

    if (id === "ARC-01") {
      return areAllPhasesVerified(approvedWork) ? DONE : OPEN
    }

    return id === "ARC-03" && !hasSlides(values) ? OPEN : AT_APPROVAL
  })
}

// ---- 2. The hours of each phase ----

export { varianceOf }

const hoursOf = (values: JsonObject | undefined): Hours[] => {
  const rows = tableOf(values, hoursTable.key)

  return DELIVERABLE_PHASES.map((_, index) => hoursIn(rows[index]))
}

// For information. It stops nothing.
export const estimateOf = (hours: ComparedHours) =>
  estimateWithin(hours, MOST_VARIANCE)

export const hoursTotals = (values: JsonObject | undefined) =>
  totalsOfHours(hoursOf(values), MOST_VARIANCE)

// ---- Live values and wrong answers ----

// Reopening a phase, or the final approval, changes the checklist and no answer.
export const lockStanding: readonly string[] = [checklistTable.key]

export function lockValues(
  values: JsonObject,
  { approvedWork }: Approved
): JsonObject {
  const plan = approvedWork?.records[CYCLE_PLAN]

  return {
    [checklistTable.key]: checklistOf(values, approvedWork).map((status) => ({
      status,
    })),
    [hoursTable.key]: hoursOf(values).map((hours, index) => ({
      planned: plannedHours(plan, index + 1) ?? NOTHING,
      ...varianceOf(hours),
    })),
    ...hoursTotals(values),
  }
}

export function lockProblems(values: JsonObject): FieldError[] {
  const slides = text.parse(values.slides)

  return [
    ...(slides !== "" && !hasSlides(values)
      ? [{ field: "slides", message: NOT_A_PDF }]
      : []),
    ...tableOf(values, hoursTable.key).flatMap((cells, row) =>
      hoursProblems(cells, { field: hoursTable.key, row })
    ),
  ]
}

// ---- The check on the phase page ----

const isWritten = (value: JsonObject[string] | undefined) =>
  text.parse(value).trim() !== ""

const unloggedPhases = (values: JsonObject | undefined) => {
  const rows = tableOf(values, hoursTable.key)
  const hours = hoursOf(values)

  return DELIVERABLE_PHASES.flatMap(({ shortPhase }, index) => {
    const { lesson, note, difficulty } = rows[index] ?? {}

    return isCompared(hours[index]!) &&
      isWritten(lesson) &&
      isWritten(note) &&
      DIFFICULTIES.includes(text.parse(difficulty))
      ? []
      : [shortPhase]
  })
}

export const everyPhaseLogged: GateCheck = {
  id: "G-7.4",
  check: "Hours logged for every phase",
  screen: PORTFOLIO_LOCK,
  limits: [],
  needed: () => `${DELIVERABLE_PHASES.length} of ${DELIVERABLE_PHASES.length}`,
  run: ({ records }) => {
    const missing = unloggedPhases(records[PORTFOLIO_LOCK])
    const { length } = DELIVERABLE_PHASES

    return {
      found: `${length - missing.length} of ${length}`,
      ...namedProblem("Not complete", missing),
    }
  },
}

// The approved plan, so the last phase is marked when it changes.
export const lockUses: readonly GateUse[] = [
  { screen: PORTFOLIO_LOCK, tool: CYCLE_PLAN, field: "cycles" },
]
