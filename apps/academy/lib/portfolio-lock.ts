import type { JsonObject } from "@imhogen/engine/db/schema"
import { differenceText } from "@imhogen/engine/fields/computed-columns"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { ABOVE_ZERO } from "@/lib/calculations"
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
import { rounded } from "@/lib/project-limits"
import { CYCLE_PLAN, PORTFOLIO_LOCK } from "@/lib/tool-id"
import {
  AT_APPROVAL,
  CHECKLIST_ROWS,
  DIFFICULTIES,
  DONE,
  OPEN,
  OPTIONAL,
  checklistTable,
  hoursTable,
} from "@/workbooks/02G/lock-tables"
import { DELIVERABLE_PHASES } from "@/workbooks/02G/parity-tables"

// The sums and rules of 02G-P7.3, for its page as it is typed, the server and the checks
// of its phase.

type Approved = Pick<GateWork, "approvedWork">

const NOTHING = "-"

// What a link in place of a file is told, as the file cell says it of another kind of
// file. A link does not stay with the project.
export const NOT_A_PDF = "Upload a PDF file."

export const WITHIN = "Within 15%"

export const OVER = "Over 15%: review the effort"

const MOST_VARIANCE = 15

// ---- 1. The closing checklist ----

export type ChecklistStatus =
  typeof DONE | typeof OPEN | typeof AT_APPROVAL | typeof OPTIONAL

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

const number = z.number().optional().catch(undefined)

const aboveZero = z.number().positive().optional().catch(undefined)

type Hours = { estimated?: number; actual?: number }

type Compared = { estimated: number; actual: number }

const isCompared = (hours: Hours): hours is Compared =>
  hours.estimated !== undefined && hours.actual !== undefined

const hoursOf = (values: JsonObject | undefined): Hours[] => {
  const rows = tableOf(values, hoursTable.key)

  return DELIVERABLE_PHASES.map((_, index) => ({
    estimated: aboveZero.parse(rows[index]?.estimated),
    actual: aboveZero.parse(rows[index]?.actual),
  }))
}

const percentOf = ({ estimated, actual }: Compared) =>
  rounded(((actual - estimated) / estimated) * 100)

function percentText(hours: Compared) {
  const shown = Number(percentOf(hours).toFixed(1))

  return shown === 0 ? "0%" : `${shown > 0 ? "+" : ""}${shown.toFixed(1)}%`
}

// Actual less estimated, "+1.5" and "+12.5%", each "-" while one of the two is missing.
export const varianceOf = (hours: Hours) =>
  isCompared(hours)
    ? {
        variance: differenceText(hours.actual, hours.estimated, true),
        variancePercent: percentText(hours),
      }
    : { variance: NOTHING, variancePercent: NOTHING }

// For information. It stops nothing.
export const estimateOf = (hours: Compared) =>
  Math.abs(percentOf(hours)) <= MOST_VARIANCE ? WITHIN : OVER

const sumOf = (values: (number | undefined)[]) => {
  const known = values.filter((value) => value !== undefined)

  return known.length === 0
    ? undefined
    : rounded(known.reduce((total, each) => total + each, 0))
}

// The total compares only once every row has both numbers.
export function hoursTotals(values: JsonObject | undefined) {
  const rows = hoursOf(values)

  const hours = {
    estimated: sumOf(rows.map(({ estimated }) => estimated)),
    actual: sumOf(rows.map(({ actual }) => actual)),
  }

  const isWhole = rows.every(isCompared) && isCompared(hours)
  const { variance, variancePercent } = varianceOf(isWhole ? hours : {})

  return {
    estimatedHours: hours.estimated?.toString() ?? "",
    actualHours: hours.actual?.toString() ?? "",
    varianceHours: isWhole ? `${variance} h` : NOTHING,
    variancePercent,
    estimate: isWhole ? estimateOf(hours) : NOTHING,
  }
}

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
      ["estimated", "actual"].flatMap((column) => {
        const typed = number.parse(cells[column])

        return typed === undefined || typed > 0
          ? []
          : [{ field: hoursTable.key, row, column, message: ABOVE_ZERO }]
      })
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
