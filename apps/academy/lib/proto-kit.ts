import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { ABOVE_ZERO, ZERO_OR_MORE } from "@/lib/calculations"
import { WHOLE_NUMBER } from "@/lib/definitive-spec"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import {
  limitOf,
  NOT_SET,
  numberText,
  rounded,
  withUnit,
} from "@/lib/project-limits"
import { isRowStarted } from "@/lib/started-rows"
import { leftText } from "@/lib/total-within"
import {
  COMPLETE,
  KITTED,
  NOT_STARTED,
  stepStatuses,
  YES,
} from "@/workbooks/02F/lists"
import { kitsTable, stepsTable } from "@/workbooks/02F/tables"

// The sums and rules of Proto Plan & Kit (02F-P6.1): on the page as it is typed, on the
// server, in the checks G-6.1 to G-6.4 and in the clearance (lib/build-safety.ts). All
// are pure functions of the saved answers and the project's limits.

export const FILES_FIRST =
  "The drawing files must be ready before this step starts."

const numberIn = z.number().optional().catch(undefined)

const text = z.string().catch("")

export const textIn = (row: JsonObject | undefined, key: string) =>
  text.parse(row?.[key]).trim()

// A table as a check reads it. It has no records of an earlier phase, so any part picked
// is an answer there. A part that was removed is marked at its cell, and refused as the
// phase is submitted.
export const asChecked = (table: TableField): TableField => ({
  ...table,
  columns: table.columns.map((column) =>
    column.type === "select" && column.optionsFrom
      ? { key: column.key, label: column.label, type: "text", required: true }
      : column
  ),
})

const kitsAsChecked = asChecked(kitsTable)

export type Kit = {
  id: string
  quantity: number
  cost: number
  isComplete: boolean
  isCertified: boolean
  isKitted: boolean
  // Complete, certified and in the workshop.
  isReady: boolean
  // Whether somebody wrote in the row. An untouched one is in no total.
  isStarted: boolean
}

export function kitsOf(payload: JsonObject | undefined): Kit[] {
  const finished = finishedRows(kitsAsChecked, payload)

  return tableOf(payload, kitsTable.key).map((row, index) => {
    const quantity = numberIn.parse(row.quantity) ?? 0
    const cost = numberIn.parse(row.cost) ?? 0

    const isComplete =
      finished[index]! &&
      quantity > 0 &&
      Number.isInteger(quantity) &&
      cost >= 0

    const isCertified = isComplete && row.certified === YES
    const isKitted = isComplete && row.status === KITTED

    return {
      id: textIn(row, "id"),
      quantity,
      cost,
      isComplete,
      isCertified,
      isKitted,
      isReady: isCertified && isKitted,
      isStarted: isRowStarted(kitsTable, row),
    }
  })
}

export type BuildStep = {
  id: string
  estimatedHours: number
  actualHours: number
  isComplete: boolean
  hasFiles: boolean
  // Complete, with its drawing files ready and its work finished.
  isDone: boolean
  isStarted: boolean
}

export function stepsOf(payload: JsonObject | undefined): BuildStep[] {
  const finished = finishedRows(stepsTable, payload)

  return tableOf(payload, stepsTable.key).map((row, index) => {
    const estimatedHours = numberIn.parse(row.estimatedHours) ?? 0
    const actualHours = numberIn.parse(row.actualHours) ?? 0
    const isComplete = finished[index]! && estimatedHours > 0 && actualHours > 0
    const hasFiles = isComplete && row.filesReady === YES

    return {
      id: textIn(row, "id"),
      estimatedHours,
      actualHours,
      isComplete,
      hasFiles,
      isDone: hasFiles && row.status === COMPLETE,
      isStarted: isRowStarted(stepsTable, row),
    }
  })
}

// The sum over the complete rows, or nothing while there is none.
function sumOf<Row extends { isComplete: boolean }>(
  rows: readonly Row[],
  value: (row: Row) => number
): number | undefined {
  const complete = rows.filter(({ isComplete }) => isComplete)

  return complete.length === 0
    ? undefined
    : rounded(complete.reduce((sum, row) => sum + value(row), 0))
}

export const kitCostOf = (payload: JsonObject | undefined) =>
  sumOf(kitsOf(payload), ({ cost }) => cost)

export const buildHoursOf = (payload: JsonObject | undefined) =>
  sumOf(stepsOf(payload), ({ actualHours }) => actualHours)

export function protoKitValues(
  payload: JsonObject,
  { limits }: Pick<Around, "limits">
): JsonObject {
  const kits = kitsOf(payload).filter(({ isStarted }) => isStarted)
  const steps = stepsOf(payload).filter(({ isStarted }) => isStarted)
  const cost = kitCostOf(payload) ?? 0
  const hours = buildHoursOf(payload) ?? 0
  const cap = limits.prototype_budget_cap
  const most = limits.max_build_hours

  const outOf = (count: number, all: number) => `${count} of ${all}`

  return {
    kitsCertified: outOf(
      kits.filter(({ isCertified }) => isCertified).length,
      kits.length
    ),
    kitsKitted: outOf(
      kits.filter(({ isKitted }) => isKitted).length,
      kits.length
    ),
    pieces: numberText(sumOf(kits, ({ quantity }) => quantity) ?? 0),
    kitCost: withUnit(limitOf("prototype_budget_cap"), cost),
    budgetCap:
      cap === null ? NOT_SET : withUnit(limitOf("prototype_budget_cap"), cap),
    budgetLeft: leftText("prototype_budget_cap", cost, cap),
    filesReady: outOf(
      steps.filter(({ hasFiles }) => hasFiles).length,
      steps.length
    ),
    stepsComplete: outOf(
      steps.filter(({ isDone }) => isDone).length,
      steps.length
    ),
    estimatedHours: numberText(
      sumOf(steps, ({ estimatedHours }) => estimatedHours) ?? 0
    ),
    actualHours: numberText(hours),
    maxHours: most === null ? NOT_SET : numberText(most),
    hoursLeft: leftText("max_build_hours", hours, most),
  }
}

const startedStatuses: readonly string[] = stepStatuses.filter(
  (status) => status !== NOT_STARTED
)

// What is wrong beyond the cells' own rules. Removed parts and too few rows are reported
// by the engine's tableProblems.
export function protoKitProblems(payload: JsonObject): FieldError[] {
  const wrong = (
    table: TableField,
    row: number,
    column: string,
    message: string | undefined
  ): FieldError[] =>
    message ? [{ field: table.key, row, column, message }] : []

  const aboveZero = (value: JsonObject[string] | undefined) =>
    (numberIn.parse(value) ?? 1) > 0 ? undefined : ABOVE_ZERO

  return [
    ...tableOf(payload, kitsTable.key).flatMap((row, index) => [
      ...wrong(
        kitsTable,
        index,
        "quantity",
        aboveZero(row.quantity) ??
          (Number.isInteger(numberIn.parse(row.quantity) ?? 1)
            ? undefined
            : WHOLE_NUMBER)
      ),
      ...wrong(
        kitsTable,
        index,
        "cost",
        (numberIn.parse(row.cost) ?? 0) < 0 ? ZERO_OR_MORE : undefined
      ),
    ]),
    ...tableOf(payload, stepsTable.key).flatMap((row, index) => [
      ...wrong(
        stepsTable,
        index,
        "estimatedHours",
        aboveZero(row.estimatedHours)
      ),
      ...wrong(stepsTable, index, "actualHours", aboveZero(row.actualHours)),
      ...wrong(
        stepsTable,
        index,
        "status",
        startedStatuses.includes(textIn(row, "status")) &&
          row.filesReady !== YES
          ? FILES_FIRST
          : undefined
      ),
    ]),
  ]
}
