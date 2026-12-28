import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { tableOf, type GateWork } from "@/lib/gate"
import {
  limitOf,
  rounded,
  withUnit,
  type LimitsNow,
} from "@/lib/project-limits"
import { isRowStarted } from "@/lib/started-rows"
import { testPlanNames } from "@/lib/test-plan"
import { PRE_TEST } from "@/lib/tool-id"

import {
  instrumentsIn,
  notCalibrated,
  uncalibratedOn,
} from "../instrument-picks"
import { rowStates, YES } from "../settled-tables"
import { numberOf } from "./doe-tables"
import {
  checks,
  CLEARED,
  HOLD,
  OVER,
  PASS,
  uncertainty,
  wrongInQuantity,
} from "./pre-test-tables"
import {
  checkStates,
  clearedText,
  TESTING_CLEARED,
  TESTING_ON_HOLD,
  testingClearance,
} from "./testing-clearance"

// What the app works out on P6.2 and what is wrong in it, as it is typed and in the checks.
// None of it is stored.

const NOTHING = "-"

type Payload = JsonObject | undefined

// Twice the combined uncertainty holds the true value in about 95% of cases.
const COVERAGE = 2

export type Uncertainty = {
  id: string
  isFinished: boolean
  combined?: number
  expanded?: number
  // In percent of the nominal value.
  relative?: number
}

export function uncertaintiesOf(payload: Payload): Uncertainty[] {
  const states = rowStates(uncertainty, payload)

  return tableOf(payload, uncertainty.field.key).map((row, index) => {
    const { id, isFinished } = states[index]!
    const typeA = numberOf(row, "typeA")
    const typeB = numberOf(row, "typeB")
    const nominal = numberOf(row, "nominal")

    if (
      typeA === undefined ||
      typeB === undefined ||
      Math.min(typeA, typeB) < 0 ||
      Math.max(typeA, typeB) === 0
    ) {
      return { id, isFinished }
    }

    const combined = Math.hypot(typeA, typeB)
    const expanded = COVERAGE * combined

    return {
      id,
      isFinished,
      combined: rounded(combined),
      expanded: rounded(expanded),
      ...(nominal !== undefined &&
        nominal > 0 && { relative: rounded((expanded / nominal) * 100) }),
    }
  })
}

const LIMIT = "max_relative_uncertainty"

const limitIn = ({ [LIMIT]: limit }: LimitsNow) =>
  rounded(limit ?? limitOf(LIMIT).startsOn!)

// "3.5%"
export const uncertaintyLimitText = (limits: LimitsNow) =>
  withUnit(limitOf(LIMIT), limitIn(limits))

export const isOver = ({ relative }: Uncertainty, limits: LimitsNow) =>
  relative !== undefined && relative > limitIn(limits)

const relativeText = (relative: number) => relative.toFixed(2)

// "3.24%", or "-" while there is none.
export function highestText(all: readonly Uncertainty[]): string {
  const found = all.flatMap(({ relative }) => relative ?? [])

  return found.length === 0 ? NOTHING : `${relativeText(Math.max(...found))}%`
}

const asText = (value: number | undefined) =>
  value === undefined ? NOTHING : String(value)

export function preTestValues(
  payload: JsonObject,
  { records, limits, testPlan = "not_asked" }: GateWork
): JsonObject {
  const states = checkStates(payload, records[PRE_TEST])
  const all = uncertaintiesOf(payload)

  const { isCleared } = testingClearance({
    // As it is typed, with the instruments it holds.
    records: { [PRE_TEST]: { ...records[PRE_TEST], ...payload } },
    testPlan,
  })

  return {
    [checks.field.key]: tableOf(payload, checks.field.key).map(
      (row, index) => ({
        ...row,
        // Nothing is said of a row nobody has written in.
        clearance: states[index]!.isCleared
          ? CLEARED
          : isRowStarted(checks.field, row)
            ? HOLD
            : NOTHING,
      })
    ),
    [checks.count.key]: clearedText(states),
    testPlan: testPlanNames[testPlan],
    testing: isCleared ? TESTING_CLEARED : TESTING_ON_HOLD,
    [uncertainty.field.key]: tableOf(payload, uncertainty.field.key).map(
      (row, index) => {
        const each = all[index]!
        const { combined, expanded, relative } = each

        return {
          ...row,
          combined: asText(combined),
          expanded: asText(expanded),
          relative: relative === undefined ? NOTHING : relativeText(relative),
          gate:
            relative === undefined
              ? NOTHING
              : isOver(each, limits)
                ? OVER
                : PASS,
        }
      }
    ),
    [uncertainty.count.key]: highestText(all),
    uncertaintyLimit: uncertaintyLimitText(limits),
  }
}

export function preTestProblems(
  payload: JsonObject,
  { records }: GateWork
): FieldError[] {
  const register = instrumentsIn(payload, records[PRE_TEST])

  return [
    ...tableOf(payload, checks.field.key).flatMap((each, row) => {
      const ids =
        each.cleared === YES ? uncalibratedOn(each, "checkedOn", register) : []

      return ids.length === 0
        ? []
        : [
            {
              field: checks.field.key,
              row,
              column: "instruments",
              message: notCalibrated(ids),
            },
          ]
    }),
    ...tableOf(payload, uncertainty.field.key).flatMap((each, row) =>
      wrongInQuantity(each).map((wrong) => ({
        field: uncertainty.field.key,
        row,
        ...wrong,
      }))
    ),
  ]
}
