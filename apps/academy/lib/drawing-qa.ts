import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { finishedRows } from "@/lib/finished-rows"
import { tableOf } from "@/lib/gate"
import { percentText } from "@/lib/process-steps"
import { isRowStarted } from "@/lib/started-rows"
import {
  CLOSED,
  DONE,
  drawingGates,
  drawingsTable,
  FAIL,
  NOT_APPLICABLE,
  PASS,
  PENDING_FIX,
  redlinesTable,
} from "@/workbooks/02E/drawing-tables"

// The worked-out cells, totals and rules of EDDMS 7-Gate & QA (02E-P6.3), on the
// page as it is typed, on the server, in G-5.6 and G-5.7, and for later phases.
// Everything here is a pure function of the screen's saved answers.

export const NO_GATE_APPLIES = "At least one gate applies to every drawing."

export const FAILED_STAYS_OPEN =
  "A failed check stays on Pending Fix until it passes."

export const READY_FOR_QA = "Ready for QA"

export const IN_PROGRESS = "In Progress"

const text = z.string().catch("")

const textIn = (row: JsonObject, key: string) => text.parse(row[key]).trim()

export type DrawingState = {
  id: string
  title: string
  revision: string
  // The answer of each gate, in the order of the gates.
  gates: string[]
  gatesDone: number
  // Whether all seven gates are on N/A, on which nobody did anything.
  noneApplies: boolean
  isReady: boolean
  isComplete: boolean
  // Whether somebody wrote in the row. An untouched one is in no total.
  isStarted: boolean
}

const passedGate = (answer: string) =>
  answer === DONE || answer === NOT_APPLICABLE

// Every drawing with its state, for the screen, G-5.6 and later phases.
export function drawingsOf(payload: JsonObject | undefined): DrawingState[] {
  const finished = finishedRows(drawingsTable, payload)

  return tableOf(payload, drawingsTable.key).map((row, index) => {
    const gates = drawingGates.map(({ key }) => textIn(row, key))
    const gatesDone = gates.filter(passedGate).length

    return {
      id: textIn(row, "id"),
      title: textIn(row, "title"),
      revision: textIn(row, "revision"),
      gates,
      gatesDone,
      noneApplies: gates.every((answer) => answer === NOT_APPLICABLE),
      isReady: gatesDone === gates.length && gates.includes(DONE),
      isComplete: finished[index]!,
      isStarted: isRowStarted(drawingsTable, row),
    }
  })
}

export type RedlineCheck = {
  id: string
  focusArea: string
  sheets: string[]
  item: string
  finding: string
  owners: string[]
  result: string
  status: string
  action: string
  isComplete: boolean
  // Complete, passed and closed. A failed check marked Closed is not.
  isClosed: boolean
  isStarted: boolean
}

// Every check of the redline and parity log, for the screen, G-5.7 and later phases.
export function redlineChecksOf(
  payload: JsonObject | undefined
): RedlineCheck[] {
  const finished = finishedRows(redlinesTable, payload)

  return tableOf(payload, redlinesTable.key).map((row, index) => {
    const result = textIn(row, "result")
    const status = textIn(row, "status")
    const isComplete = finished[index]!

    return {
      id: textIn(row, "id"),
      focusArea: textIn(row, "focusArea"),
      sheets: picksOf(textIn(row, "sheets")),
      item: textIn(row, "item"),
      finding: textIn(row, "finding"),
      owners: picksOf(textIn(row, "owner")),
      result,
      status,
      action: textIn(row, "action"),
      isComplete,
      isClosed: isComplete && result === PASS && status === CLOSED,
      isStarted: isRowStarted(redlinesTable, row),
    }
  })
}

export const openFixesOf = (checks: readonly RedlineCheck[]) =>
  checks.filter(({ status }) => status === PENDING_FIX).length

export function drawingQaValues(payload: JsonObject): JsonObject {
  const drawings = drawingsOf(payload)
  const sheets = drawings.filter(({ isStarted }) => isStarted)
  const ready = sheets.filter(({ isReady }) => isReady).length
  const checks = redlineChecksOf(payload)
  const written = checks.filter(({ isStarted }) => isStarted)
  const passed = written.filter(({ result }) => result === PASS).length

  return {
    [drawingsTable.key]: drawings.map(({ gatesDone, isReady }) => ({
      gatesDone: `${gatesDone} of ${drawingGates.length}`,
      readyForQa: isReady ? READY_FOR_QA : IN_PROGRESS,
    })),
    sheetsReady: `${ready} of ${sheets.length}`,
    shareReady: percentText(
      sheets.length === 0 ? undefined : (ready / sheets.length) * 100
    ),
    donePerGate: drawingGates
      .map(({ label }, at) => {
        const done = sheets.filter(({ gates }) => passedGate(gates[at]!)).length

        return `${label} ${done} of ${sheets.length}`
      })
      .join(", "),
    checksPassed: `${passed} of ${written.length}`,
    openFixes: String(openFixesOf(checks)),
  }
}

// What is wrong beyond the cells' own rules. Removed picks and too few rows are
// reported by the engine's tableProblems.
export function drawingQaProblems(payload: JsonObject): FieldError[] {
  return [
    ...drawingsOf(payload).flatMap(({ noneApplies }, row) =>
      noneApplies
        ? [
            {
              field: drawingsTable.key,
              row,
              column: drawingGates[0].key,
              message: NO_GATE_APPLIES,
            },
          ]
        : []
    ),
    ...redlineChecksOf(payload).flatMap(({ result, status }, row) =>
      result === FAIL && status === CLOSED
        ? [
            {
              field: redlinesTable.key,
              row,
              column: "status",
              message: FAILED_STAYS_OPEN,
            },
          ]
        : []
    ),
  ]
}
