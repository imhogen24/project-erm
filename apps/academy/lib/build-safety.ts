import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { finishedRows } from "@/lib/finished-rows"
import { allProblems, tableOf, type GateWork } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { namedProblem } from "@/lib/named-problem"
import { asChecked, stepsOf, textIn } from "@/lib/proto-kit"
import { isRowStarted } from "@/lib/started-rows"
import { BUILD_SAFETY, PROTO_KIT } from "@/lib/tool-id"
import {
  CLEARED,
  CLOSED,
  FAIL,
  HOLD,
  LEAST,
  MINOR,
  NO,
  PASS,
  POWER_ON_CLEARED,
  POWER_ON_HOLD,
  YES,
} from "@/workbooks/02F/lists"
import { deviationsTable, safetyTable } from "@/workbooks/02F/tables"

// The worked-out cells, totals and rules of Build & Safety (02F-P6.2), and whether the
// machine may be switched on: on the page as it is typed, on the server, in the checks
// G-6.5 and G-6.6, and for the test results of P6.3. All are pure functions of the
// saved answers.

export const SAY_WHETHER = "Say whether the machine differs from its drawings."

export const ADD_DEVIATION = "Add the deviation below."

export const LOG_HAS_ONE = "The log below has a deviation."

export const CAD_FIRST = "The CAD must show this change before it is closed."

const deviationsAsChecked = asChecked(deviationsTable)

export type Deviation = {
  id: string
  isInCad: boolean
  // Complete, in the CAD and with the status Closed.
  isClosed: boolean
  // Major or Critical. One without a severity counts as such until someone picks one.
  isSevere: boolean
  isStarted: boolean
}

export function deviationsOf(payload: JsonObject | undefined): Deviation[] {
  const finished = finishedRows(deviationsAsChecked, payload)

  return tableOf(payload, deviationsTable.key).map((row, index) => {
    const isInCad = finished[index]! && row.cadSynced === YES

    return {
      id: textIn(row, "id"),
      isInCad,
      isClosed: isInCad && row.status === CLOSED,
      isSevere: textIn(row, "severity") !== MINOR,
      isStarted: isRowStarted(deviationsTable, row),
    }
  })
}

export type SafetyCheck = {
  id: string
  isCleared: boolean
  isFailed: boolean
}

export function safetyChecksOf(payload: JsonObject | undefined): SafetyCheck[] {
  const finished = finishedRows(safetyTable, payload)

  return tableOf(payload, safetyTable.key).map((row, index) => ({
    id: textIn(row, "id"),
    isCleared: finished[index]! && row.result === PASS,
    isFailed: row.result === FAIL,
  }))
}

// What is missing in the answer to whether the machine differs from its drawings:
// the answer itself, or after Yes, the deviation nobody wrote down yet.
export function differenceProblem(payload: JsonObject | undefined) {
  const differs = textIn(payload, "differs")
  const isLogged = deviationsOf(payload).some(({ isStarted }) => isStarted)

  if (![YES, NO].includes(differs)) {
    return { problem: SAY_WHETHER }
  }

  return differs === YES && !isLogged ? { problem: ADD_DEVIATION } : {}
}

export const tooFew = (count: number, least: number, what: string) =>
  count < least ? { problem: `${count} of ${least} ${what}.` } : {}

export const idsOf = (rows: readonly { id: string }[]) =>
  rows.map(({ id }) => id)

export type Clearance = {
  isCleared: boolean
  // "Not complete: TRV-06. Not closed: DEV-02.", left out once it is cleared.
  missing?: string
}

// Whether the machine is cleared for its first powered test, from the saved answers of
// both screens of the build, and if not, what is missing. It is the one place that
// says so: P6.3 takes no test result while it says no.
export function powerOnClearance(records: GateWork["records"]): Clearance {
  const checks = safetyChecksOf(records[BUILD_SAFETY])
  const steps = stepsOf(records[PROTO_KIT])

  const { problem } = allProblems(
    tooFew(checks.length, LEAST.checks, "safety checks"),
    namedProblem("Not passed", idsOf(checks.filter((each) => !each.isCleared))),
    tooFew(steps.length, LEAST.steps, "build steps"),
    namedProblem("Not complete", idsOf(steps.filter((each) => !each.isDone))),
    namedProblem("Not closed", idsOf(openSevereOf(records[BUILD_SAFETY]))),
    differenceProblem(records[BUILD_SAFETY])
  )

  return problem === undefined
    ? { isCleared: true }
    : { isCleared: false, missing: problem }
}

const openSevereOf = (payload: JsonObject | undefined) =>
  deviationsOf(payload).filter(
    ({ isSevere, isClosed }) => isSevere && !isClosed
  )

export function buildSafetyValues(
  payload: JsonObject,
  { records }: Pick<Around, "records">
): JsonObject {
  const deviations = deviationsOf(payload)
  const checks = safetyChecksOf(payload)
  const steps = stepsOf(records[PROTO_KIT])

  const count = <Row>(rows: readonly Row[], holds: (row: Row) => boolean) =>
    rows.filter(holds).length

  // Every row counts, as in the checks and the clearance: a row nobody wrote in holds
  // the power too. Never out of fewer than there must be.
  const outOf = (done: number, rows: readonly unknown[], least: number) =>
    `${done} of ${Math.max(rows.length, least)}`

  const { isCleared } = powerOnClearance({
    [PROTO_KIT]: records[PROTO_KIT],
    [BUILD_SAFETY]: payload,
  })

  return {
    deviationsCount: String(deviations.length),
    inCad: `${count(deviations, ({ isInCad }) => isInCad)} of ${deviations.length}`,
    openDeviations: String(count(deviations, ({ isClosed }) => !isClosed)),
    [safetyTable.key]: checks.map((check) => ({
      clearance: check.isCleared ? CLEARED : HOLD,
    })),
    checksPassed: outOf(
      count(checks, (check) => check.isCleared),
      checks,
      LEAST.checks
    ),
    stepsComplete: outOf(
      count(steps, ({ isDone }) => isDone),
      steps,
      LEAST.steps
    ),
    openSevere: String(openSevereOf(payload).length),
    powerOn: isCleared ? POWER_ON_CLEARED : POWER_ON_HOLD,
  }
}

// What is wrong beyond the cells' own rules. Removed parts and too few rows are reported
// by the engine's tableProblems.
export function buildSafetyProblems(payload: JsonObject): FieldError[] {
  const hasDeviation = deviationsOf(payload).some(({ isStarted }) => isStarted)
  const differs = textIn(payload, "differs")

  const atQuestion =
    differs === YES && !hasDeviation
      ? ADD_DEVIATION
      : differs === NO && hasDeviation
        ? LOG_HAS_ONE
        : undefined

  return [
    ...(atQuestion ? [{ field: "differs", message: atQuestion }] : []),
    ...tableOf(payload, deviationsTable.key).flatMap((row, index) =>
      row.status === CLOSED && row.cadSynced !== YES
        ? [
            {
              field: deviationsTable.key,
              row: index,
              column: "status",
              message: CAD_FIRST,
            },
          ]
        : []
    ),
  ]
}
