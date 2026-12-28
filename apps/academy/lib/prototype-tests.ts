import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { testKinds, type TestKind } from "@/db/project-lists"
import { powerOnClearance } from "@/lib/build-safety"
import { NOT_RUN } from "@/lib/failed-tests"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateTest } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { rounded } from "@/lib/project-limits"
import { asChecked, textIn } from "@/lib/proto-kit"
import { ederProperties, IS } from "@/lib/spec-lists"
import {
  inUnit,
  meetsTarget,
  targetIn,
  targetText,
  type Target,
} from "@/lib/spec-targets"
import { isRowStarted } from "@/lib/started-rows"
import { TEST_VS_SPEC } from "@/lib/tool-id"
import {
  FAIL,
  NO,
  PASS,
  PENDING,
  POWER_ON_CLEARED,
  POWER_ON_HOLD,
  RUN,
  YES,
} from "@/workbooks/02F/lists"
import { POWER_LOCK, testsTable } from "@/workbooks/02F/test-table"

// The tests of the prototype against its specification (02F-P6.3): the worked-out cells,
// totals and rules, on the page as it is typed, on the server, in the checks G-6.7 and
// G-6.8, and in the list of failed tests. All are pure functions of the saved answers,
// which hold the specifications of the first phase too.

export const NOT_CLEARED =
  "The machine is not cleared for powered test. Finish P6.1 and P6.2 first."

export const IS_SAFETY = "A test of a safety specification is a safety test."

export const TYPE_MEASURED = "Type what you measured."

export const TYPE_FOUND =
  "Type what you found, and say whether it meets the target."

export const LEAVE_EMPTY = "Leave this empty for this specification."

const SAFETY_PROPERTY: (typeof ederProperties)[number] = "Pr5 Safety/Reg"

const numberIn = z.number().optional().catch(undefined)

const kindIn = z.enum(testKinds).optional().catch(undefined)

type Specification = {
  target: Target
  unit: string
  isSafety: boolean
}

// The specifications the screen holds, by their ID.
const specificationsOf = (payload: JsonObject | undefined) =>
  new Map(
    tableOf(payload, "specifications").map((row): [string, Specification] => [
      textIn(row, "id"),
      {
        target: targetIn(row),
        unit: textIn(row, "unit"),
        isSafety: row.property === SAFETY_PROPERTY,
      },
    ])
  )

export type TestResult =
  typeof PASS | typeof FAIL | typeof NOT_RUN | typeof PENDING

// The result of one test. Nobody picks it: a number is compared, and only a target in
// words has a person's answer.
function resultOf(
  row: JsonObject,
  spec: Specification | undefined
): TestResult {
  if (row.ran === NOT_RUN) {
    return NOT_RUN
  }

  if (row.ran !== RUN || !spec) {
    return PENDING
  }

  if (spec.target.comparison === IS) {
    const isJudged =
      textIn(row, "resultText") !== "" &&
      [YES, NO].includes(textIn(row, "meets"))

    return isJudged ? (row.meets === YES ? PASS : FAIL) : PENDING
  }

  const measured = numberIn.parse(row.measured)

  const isMet =
    measured === undefined ? undefined : meetsTarget(spec.target, measured)

  return isMet === undefined ? PENDING : isMet ? PASS : FAIL
}

const testsAsChecked = asChecked(testsTable)

export type PrototypeTest = {
  id: string
  metric: string
  // Safety for every test of a safety specification, of one that was removed, as nobody
  // can tell any more what it was, and until somebody says which.
  kind: TestKind
  // "At least 150 kg/hr", or "-" without a specification.
  target: string
  // "4 drops/min", or the words of a result that is no number.
  found: string
  result: TestResult
  // Every cell it needs is filled in, its specification exists, and it is not Pending.
  isReported: boolean
}

export function prototypeTestsOf(
  payload: JsonObject | undefined
): PrototypeTest[] {
  const specifications = specificationsOf(payload)
  const finished = finishedRows(testsAsChecked, payload)

  return tableOf(payload, testsTable.key).map((row, index) => {
    const specId = textIn(row, "spec")
    const spec = specifications.get(specId)
    const isRemoved = specId !== "" && !spec
    const result = resultOf(row, spec)
    const measured = numberIn.parse(row.measured)

    return {
      id: textIn(row, "id"),
      metric: textIn(row, "metric"),
      kind:
        isRemoved || spec?.isSafety
          ? "Safety"
          : (kindIn.parse(row.kind) ?? "Safety"),
      target: spec ? targetText(spec.target, spec.unit) : "-",
      found:
        spec?.target.comparison === IS
          ? textIn(row, "resultText")
          : measured === undefined
            ? ""
            : inUnit(measured, spec?.unit ?? ""),
      result,
      isReported: finished[index]! && spec !== undefined && result !== PENDING,
    }
  })
}

// The tests on Fail or Not run, whatever their kind, in the order of the table.
export const failedPrototypeTests = (
  payload: JsonObject | undefined
): GateTest[] =>
  prototypeTestsOf(payload)
    .filter(({ result }) => result === FAIL || result === NOT_RUN)
    .map(({ id, metric, kind, target, found, result }) => ({
      id,
      name: metric,
      kind,
      needed: target,
      ...(result === FAIL && { found }),
      screen: TEST_VS_SPEC,
    }))

// Somebody who only reads gets no answers before the first save, and then the
// specifications are only in what the screen copies from the first phase.
export const withSpecifications = (
  values: JsonObject,
  { records }: Pick<Around, "records">
): JsonObject =>
  values.specifications === undefined
    ? {
        ...values,
        specifications: records[TEST_VS_SPEC]?.specifications ?? [],
      }
    : values

export function testValues(
  values: JsonObject,
  around: Pick<Around, "records">
): JsonObject {
  const payload = withSpecifications(values, around)
  const tests = prototypeTestsOf(payload)
  const { isCleared, missing } = powerOnClearance(around.records)

  const count = (result: TestResult) =>
    tests.filter((test) => test.result === result).length

  const isStarted = tableOf(payload, testsTable.key).some((row) =>
    isRowStarted(testsTable, row)
  )

  const passed = count(PASS)

  return {
    powerOn: isCleared ? POWER_ON_CLEARED : `${POWER_ON_HOLD}. ${missing}`,
    [POWER_LOCK]: isCleared ? "" : NOT_CLEARED,
    [testsTable.key]: tests.map(({ target, result }) => ({ target, result })),
    // Every row counts, as in the checks.
    passed: `${passed} of ${tests.length}`,
    passRate: isStarted
      ? `${rounded((passed / tests.length) * 100).toFixed(1)}%`
      : "-",
    failed: String(count(FAIL)),
    notRun: String(count(NOT_RUN)),
  }
}

// What is wrong in the cells of one test beyond their own rules.
function wrongIn(
  row: JsonObject,
  { target, isSafety }: Specification
): { column: string; message: string }[] {
  const isEmpty = (key: string) =>
    row[key] === undefined || row[key] === null || textOf(row[key]) === ""

  const isRun = row.ran === RUN

  const inWords = ["resultText", "meets"]

  const [needed, unused, ask] =
    target.comparison === IS
      ? [inWords, ["measured"], TYPE_FOUND]
      : [["measured"], inWords, TYPE_MEASURED]

  return [
    ...(isSafety && row.kind === "Performance"
      ? [{ column: "kind", message: IS_SAFETY }]
      : []),
    ...needed
      .filter((column) => isRun && isEmpty(column))
      .map((column) => ({ column, message: ask })),
    ...unused
      .filter((column) => !isEmpty(column))
      .map((column) => ({ column, message: LEAVE_EMPTY })),
  ]
}

const textOf = (value: JsonObject[string]) => String(value).trim()

// A specification that was removed, and too few rows, are reported by the engine's
// tableProblems. A test on Not yet is no wrong answer: G-6.7 names it.
export function testProblems(
  values: JsonObject,
  around: Pick<Around, "records">
): FieldError[] {
  const payload = withSpecifications(values, around)
  const specifications = specificationsOf(payload)

  return tableOf(payload, testsTable.key).flatMap((row, index) => {
    const spec = specifications.get(textIn(row, "spec"))

    return spec?.target.comparison === undefined
      ? []
      : wrongIn(row, spec).map((wrong) => ({
          field: testsTable.key,
          row: index,
          ...wrong,
        }))
  })
}
