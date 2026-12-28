import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import { CAD_FIRST, safetyChecksOf } from "@/lib/build-safety"
import { NOT_RUN } from "@/lib/failed-tests"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateWork } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { textIn } from "@/lib/proto-kit"
import {
  prototypeTestsOf,
  testProblems,
  testValues,
  withSpecifications,
  type PrototypeTest,
} from "@/lib/prototype-tests"
import { BUILD_SAFETY, TEST_VS_SPEC } from "@/lib/tool-id"
import { changeOrdersTable } from "@/workbooks/02F/change-order-table"
import { CLOSED, FAIL, PASS, YES } from "@/workbooks/02F/lists"

// The change orders of the prototype (02F-P6.3): the re-test result, the totals and the
// rules, on the page as it is typed, on the server, and in the checks G-6.9 and G-6.10.
// All are pure functions of the saved answers of P6.2 and P6.3.

export const PENDING_RETEST = "Pending re-test"

export const RETEST_FIRST = "Test again, and pass, before this is closed."

type Outcome = "passed" | "failed" | "pending"

const outcomeOf = ({ result }: PrototypeTest): Outcome =>
  result === PASS
    ? "passed"
    : result === FAIL || result === NOT_RUN
      ? "failed"
      : "pending"

// The table with the rows P6.2 has now in its lists, so a pick of a removed one is no
// answer. The tests are read from the screen's own answers.
const withBuildRows = (safety: JsonObject | undefined): TableField => ({
  ...changeOrdersTable,
  columns: changeOrdersTable.columns.map((column) =>
    column.type === "select" && Array.isArray(column.optionsFrom)
      ? {
          ...column,
          options: ownRowOptions(
            column.optionsFrom
              .filter(({ tool }) => tool === BUILD_SAFETY)
              .map((source) => ({ ...source, tool: undefined })),
            safety ?? {}
          ),
        }
      : column
  ),
})

export type ChangeOrder = {
  id: string
  // The IDs under Linked Test/Dev.
  links: string[]
  // "Passed (FIT-01)", "Failed (TST-06)" or "Pending re-test".
  retest: string
  hasPassed: boolean
  // Complete, in the CAD, tested again with a pass, and with the status Closed.
  isClosed: boolean
  // Open, and only about tests of performance that fail or were not run. Only such a one
  // may stay open in a thesis-only pass.
  waitsForTest: boolean
}

export function changeOrdersOf(records: GateWork["records"]): ChangeOrder[] {
  const payload = records[TEST_VS_SPEC]
  const safety = records[BUILD_SAFETY]

  const tests = new Map(
    prototypeTestsOf(payload).map((test) => [test.id, test])
  )

  const outcomes = new Map<string, Outcome>([
    ...safetyChecksOf(safety).map(
      ({ id, isCleared, isFailed }): [string, Outcome] => [
        id,
        isCleared ? "passed" : isFailed ? "failed" : "pending",
      ]
    ),
    ...[...tests].map(([id, test]): [string, Outcome] => [id, outcomeOf(test)]),
  ])

  const finished = finishedRows(withBuildRows(safety), payload)

  return tableOf(payload, changeOrdersTable.key).map((row, index) => {
    const links = picksOf(textIn(row, "links"))
    const regression = picksOf(textIn(row, "regression"))

    const judged = [
      ...new Set([...regression, ...links.filter((id) => tests.has(id))]),
    ]

    const failed = judged.filter((id) => outcomes.get(id) === "failed")

    const isTested = row.testedAgain === YES

    // A linked test that passes is not enough: somebody says what was done again.
    const hasPassed =
      isTested &&
      regression.length > 0 &&
      judged.every((id) => outcomes.get(id) === "passed")

    const isClosed =
      finished[index]! &&
      row.cadRevB === YES &&
      hasPassed &&
      row.status === CLOSED

    return {
      id: textIn(row, "id"),
      links,
      retest:
        isTested && failed.length > 0
          ? `Failed (${failed.join(", ")})`
          : hasPassed
            ? `Passed (${judged.join(", ")})`
            : PENDING_RETEST,
      hasPassed,
      isClosed,
      waitsForTest:
        !isClosed &&
        links.length > 0 &&
        links.every(
          (id) =>
            tests.get(id)?.kind === "Performance" &&
            outcomes.get(id) === "failed"
        ),
    }
  })
}

// The tests on Fail that no change order names. One that was not run needs none.
export function testsWithoutOrder(
  records: GateWork["records"]
): PrototypeTest[] {
  const named = new Set(changeOrdersOf(records).flatMap(({ links }) => links))

  return prototypeTestsOf(records[TEST_VS_SPEC]).filter(
    ({ id, result }) => result === FAIL && !named.has(id)
  )
}

// The saved answers of the phase, with this screen as it is typed.
const typedRecords = (
  values: JsonObject,
  around: Pick<Around, "records">
): GateWork["records"] => ({
  ...around.records,
  [TEST_VS_SPEC]: withSpecifications(values, around),
})

// Everything the app works out on P6.3: the tests, then the change orders.
export function testAndOrderValues(
  values: JsonObject,
  around: Pick<Around, "records">
): JsonObject {
  const orders = changeOrdersOf(typedRecords(values, around))
  const closed = orders.filter(({ isClosed }) => isClosed).length

  return {
    ...testValues(values, around),
    [changeOrdersTable.key]: orders.map(({ retest }) => ({ retest })),
    // Every row counts, as in the checks.
    ordersClosed: `${closed} of ${orders.length}`,
    ordersOpen: String(orders.length - closed),
  }
}

// What is wrong on P6.3 beyond the cells' own rules. A removed test, deviation or safety
// check is reported by the engine's tableProblems. The status has one message at a time.
export function testAndOrderProblems(
  values: JsonObject,
  around: Pick<Around, "records">
): FieldError[] {
  const orders = changeOrdersOf(typedRecords(values, around))

  return [
    ...testProblems(values, around),
    ...tableOf(values, changeOrdersTable.key).flatMap((row, index) => {
      const message =
        row.status !== CLOSED
          ? undefined
          : row.cadRevB !== YES
            ? CAD_FIRST
            : orders[index]!.hasPassed
              ? undefined
              : RETEST_FIRST

      return message === undefined
        ? []
        : [
            {
              field: changeOrdersTable.key,
              row: index,
              column: "status",
              message,
            },
          ]
    }),
  ]
}
