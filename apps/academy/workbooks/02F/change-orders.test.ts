import type { JsonObject } from "@imhogen/engine/db/schema"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import { CAD_FIRST } from "@/lib/build-safety"
import { changeOrdersOf, RETEST_FIRST } from "@/lib/change-orders"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import {
  prototypeSaved,
  sampleBuildSafetyPassed,
  sampleProtoKit,
  sampleProtoKitPassed,
  sampleTestedSpec,
  sampleTests,
  sampleTestsOfSheet,
} from "@/samples/prototype"

import { testVsSpec } from "./test-vs-spec"

const FIRST = "ECO-P6-01"

type Records = Record<
  typeof PROTO_KIT | typeof BUILD_SAFETY | typeof TEST_VS_SPEC,
  JsonObject
>

// The phase as it is saved, with these tests and change orders.
const recordsWith = (tests: JsonObject): Records => ({
  [PROTO_KIT]: prototypeSaved(sampleProtoKitPassed),
  [BUILD_SAFETY]: prototypeSaved(sampleBuildSafetyPassed),
  [TEST_VS_SPEC]: {
    ...prototypeSaved(tests),
    specifications: tableOf(sampleTestedSpec, "specifications"),
  },
})

const sheet = recordsWith(sampleTestsOfSheet)

const passed = recordsWith(sampleTests())

// The same with other cells in one row of a table.
const inRow = (
  records: Records,
  toolId: keyof Records,
  table: string,
  id: string,
  cells: JsonObject
): Records => ({
  ...records,
  [toolId]: {
    ...records[toolId],
    [table]: tableOf(records[toolId], table).map((row) =>
      row.id === id ? { ...row, ...cells } : row
    ),
  },
})

const inTest = (records: Records, id: string, cells: JsonObject) =>
  inRow(records, TEST_VS_SPEC, "tests", id, cells)

const inCheck = (records: Records, id: string, result: string) =>
  inRow(records, BUILD_SAFETY, "checks", id, { result })

const inOrder = (records: Records, cells: JsonObject, id = FIRST) =>
  inRow(records, TEST_VS_SPEC, "changeOrders", id, cells)

const without = (
  records: Records,
  toolId: keyof Records,
  table: string,
  id?: string
): Records => ({
  ...records,
  [toolId]: {
    ...records[toolId],
    [table]: tableOf(records[toolId], table).filter(
      (row) => id !== undefined && row.id !== id
    ),
  },
})

const values = (records: Records) =>
  liveValues(TEST_VS_SPEC, records[TEST_VS_SPEC]!, {
    limits: startingLimits,
    records,
  })!

const retestOf = (records: Records) =>
  tableOf(values(records), "changeOrders")[0]!.retest

const run = (id: string, records: Records) =>
  gateOf("02F")
    .checks.find((check) => check.id === id)!
    .run({ records, limits: startingLimits })

const orderOf = (records: Records, id = FIRST) =>
  changeOrdersOf(records).find((order) => order.id === id)!

// The screen as the page reads it, with what P6.2 and the first phase have now.
const toolWith = (records: Records): Pick<ToolDefinition, "fields"> => ({
  fields: testVsSpec.fields.map((field) =>
    field.type === "table"
      ? {
          ...field,
          columns: field.columns.map((column) =>
            column.type === "select" && Array.isArray(column.optionsFrom)
              ? {
                  ...column,
                  options: ownRowOptions(
                    column.optionsFrom
                      .filter(({ tool }) => tool !== undefined)
                      .map((source) => ({ ...source, tool: undefined })),
                    { ...records[BUILD_SAFETY], ...sampleTestedSpec }
                  ),
                }
              : column
          ),
        }
      : field
  ),
})

const problems = (records: Records) =>
  typedProblems(TEST_VS_SPEC, records[TEST_VS_SPEC]!, toolWith(records), {
    limits: startingLimits,
    records,
  }).map(({ field, row, column, message }) => [field, row, column, message])

const PENDING_FIT = inCheck(passed, "FIT-01", "Pending")

const NOT_YET = { ran: "Not yet", measured: null }

describe("the re-test result", () => {
  it.each<[string, Records, JsonObject, string]>([
    [
      "not tested again, whatever the rows say",
      inTest(passed, "TST-06", { measured: 4 }),
      { testedAgain: "No", links: "DEV-02", regression: "FIT-01, TST-06" },
      "Pending re-test",
    ],
    [
      "a safety check that passed",
      passed,
      { links: "DEV-02", regression: "FIT-01" },
      "Passed (FIT-01)",
    ],
    [
      "a test that failed",
      sheet,
      { links: "TST-06", regression: "TST-06" },
      "Failed (TST-06)",
    ],
    [
      "one passed and one pending",
      inTest(passed, "TST-06", NOT_YET),
      { links: "DEV-02", regression: "FIT-01, TST-06" },
      "Pending re-test",
    ],
    [
      "one pending and one failed",
      inTest(PENDING_FIT, "TST-06", { measured: 4 }),
      { links: "DEV-02", regression: "FIT-01, TST-06" },
      "Failed (TST-06)",
    ],
    [
      "nothing under Regression Test",
      passed,
      { links: "TST-06", regression: "" },
      "Pending re-test",
    ],
    [
      "nothing under Regression Test, and a linked test that failed",
      sheet,
      { links: "TST-06", regression: "" },
      "Failed (TST-06)",
    ],
    [
      "a linked test that failed, beside a check that passed",
      sheet,
      { links: "TST-06", regression: "FIT-01" },
      "Failed (TST-06)",
    ],
    [
      "a linked test that is pending",
      inTest(passed, "TST-06", NOT_YET),
      { links: "TST-06", regression: "FIT-01" },
      "Pending re-test",
    ],
    [
      "a safety check that failed",
      inCheck(passed, "FIT-01", "Fail"),
      { links: "DEV-02", regression: "FIT-01, FIT-04" },
      "Failed (FIT-01)",
    ],
    [
      "a safety check that is not complete, so not Cleared",
      inRow(passed, BUILD_SAFETY, "checks", "FIT-01", { method: "" }),
      { links: "DEV-02", regression: "FIT-01" },
      "Pending re-test",
    ],
    [
      "a test that was not run",
      inTest(passed, "TST-06", { ran: "Not run", measured: null }),
      { links: "DEV-02", regression: "TST-06" },
      "Failed (TST-06)",
    ],
    [
      "several that failed",
      inTest(inCheck(passed, "FIT-01", "Fail"), "TST-02", { measured: 1 }),
      { links: "TST-02", regression: "FIT-01, FIT-04" },
      "Failed (FIT-01, TST-02)",
    ],
    [
      "all passed, each named once",
      passed,
      { links: "TST-06, DEV-02", regression: "TST-06, FIT-04" },
      "Passed (TST-06, FIT-04)",
    ],
    [
      "a row that was removed",
      passed,
      { links: "DEV-02", regression: "FIT-01, FIT-99" },
      "Pending re-test",
    ],
  ])("of %s", (_, records, cells, retest) => {
    expect(retestOf(inOrder(records, { testedAgain: "Yes", ...cells }))).toBe(
      retest
    )
  })

  it("and the totals are as on the sheet", () => {
    expect(values(sheet)).toMatchObject({
      changeOrders: [
        { retest: "Pending re-test" },
        { retest: "Passed (FIT-01)" },
        { retest: "Passed (FIT-04)" },
      ],
      ordersClosed: "2 of 3",
      ordersOpen: "1",
      // Those of the tests are still there.
      passed: "5 of 6",
    })
  })

  it("follows the tests as they are typed, for a reader without the specifications too", () => {
    const typed = { ...sheet[TEST_VS_SPEC] }

    delete typed.specifications

    expect(
      tableOf(
        liveValues(
          TEST_VS_SPEC,
          {
            ...typed,
            changeOrders: tableOf(typed, "changeOrders").map((row) => ({
              ...row,
              testedAgain: "Yes",
            })),
          },
          { limits: startingLimits, records: sheet }
        ),
        "changeOrders"
      )[0]
    ).toEqual({ retest: "Failed (TST-06)" })
  })
})

describe("a change order is closed", () => {
  const DEV = "ECO-P6-02"

  it("when it is complete, in the CAD, passed and on Closed", () => {
    expect(orderOf(sheet, DEV).isClosed).toBe(true)
  })

  it.each<[string, JsonObject]>([
    ["without a text", { change: " " }],
    ["without a category", { category: "" }],
    ["without a link", { links: "" }],
    ["without an owner", { owner: "" }],
    ["with a link to a removed deviation", { links: "DEV-99" }],
    ["with a link to a removed test", { links: "DEV-02, TST-99" }],
    ["with the CAD on Pending", { cadRevB: "Pending" }],
    ["with the CAD on No", { cadRevB: "No" }],
    ["not tested again", { testedAgain: "No" }],
    ["with nothing done again", { regression: "" }],
    ["on Open", { status: "Open" }],
  ])("not %s", (_, cells) => {
    const records = inOrder(sheet, cells, DEV)

    expect(orderOf(records, DEV).isClosed).toBe(false)
    expect(run("G-6.10", records)).toEqual({
      found: "1 of 2",
      problem: "Not closed: ECO-P6-02.",
    })
    expect(values(records)).toMatchObject({
      ordersClosed: "1 of 3",
      ordersOpen: "2",
    })
  })
})

describe("a change order waits for a failed test", () => {
  const NOT_RUN = { ran: "Not run", measured: null }

  it.each<[string, string, Records, boolean]>([
    ["a performance test on Fail", "TST-06", sheet, true],
    [
      "a performance test on Not run",
      "TST-06",
      inTest(sheet, "TST-06", NOT_RUN),
      true,
    ],
    [
      "a performance test on Pass",
      "TST-06",
      inTest(sheet, "TST-06", { measured: 0 }),
      false,
    ],
    [
      "a performance test on Pending",
      "TST-06",
      inTest(sheet, "TST-06", NOT_YET),
      false,
    ],
    [
      "a safety test on Fail",
      "TST-04",
      inTest(sheet, "TST-04", { measured: 3.4 }),
      false,
    ],
    [
      "a safety test on Fail that somebody called Performance",
      "TST-04",
      inTest(sheet, "TST-04", { measured: 3.4, kind: "Performance" }),
      false,
    ],
    ["a deviation", "DEV-02", sheet, false],
    ["a failed test and a deviation", "TST-06, DEV-02", sheet, false],
    ["a failed test and one that passes", "TST-06, TST-01", sheet, false],
    [
      "two failed tests",
      "TST-06, TST-01",
      inTest(sheet, "TST-01", { measured: 1 }),
      true,
    ],
    ["nothing", "", sheet, false],
    ["a removed test", "TST-99", sheet, false],
  ])("linked to %s", (_, links, records, waits) => {
    const linked = inOrder(records, { links })

    expect(orderOf(linked).waitsForTest).toBe(waits)

    // It is in one of the two checks, and never in both.
    expect(run("G-6.9", linked).found).toBe(waits ? "1 open" : "0 open")
    expect(run("G-6.10", linked)).toEqual(
      waits
        ? { found: "2 of 2" }
        : { found: "2 of 3", problem: "Not closed: ECO-P6-01." }
    )
  })
})

describe("the checks", () => {
  it("find what the sheet's sample has", () => {
    expect(run("G-6.9", sheet)).toEqual({
      found: "1 open",
      problem: "Not closed: ECO-P6-01.",
    })
    expect(run("G-6.10", sheet)).toEqual({ found: "2 of 2" })
  })

  it("ask for a change order for every test on Fail, and for none that was not run", () => {
    const removed = without(sheet, TEST_VS_SPEC, "changeOrders", FIRST)

    expect(run("G-6.9", removed)).toEqual({
      found: "0 open",
      problem: "No change order for: TST-06.",
    })
    expect(run("G-6.9", inTest(sheet, "TST-01", { measured: 1 })).problem).toBe(
      "Not closed: ECO-P6-01. No change order for: TST-01."
    )
    expect(
      run(
        "G-6.9",
        inTest(removed, "TST-06", { ran: "Not run", measured: null })
      )
    ).toEqual({ found: "0 open" })
  })

  it("pass without change orders when nothing failed and nothing differs", () => {
    const none = without(passed, TEST_VS_SPEC, "changeOrders")

    expect(run("G-6.9", none)).toEqual({ found: "0 open" })
    expect(run("G-6.10", none)).toEqual({ found: "None" })
    expect(values(none)).toMatchObject({
      ordersClosed: "0 of 0",
      ordersOpen: "0",
    })
    expect(problems(none)).toEqual([])
  })

  it("count only the others in the second, so one that waits is no change order there", () => {
    const only = without(
      without(sheet, TEST_VS_SPEC, "changeOrders", "ECO-P6-02"),
      TEST_VS_SPEC,
      "changeOrders",
      "ECO-P6-03"
    )

    expect(run("G-6.10", only)).toEqual({ found: "None" })
  })

  it("all pass once the test was repaired, run and typed again", () => {
    const repaired = inOrder(inTest(sheet, "TST-06", { measured: 0 }), {
      testedAgain: "Yes",
      status: "Closed",
    })

    expect(run("G-6.8", repaired)).toEqual({ found: "6 of 6" })
    expect(run("G-6.9", repaired)).toEqual({ found: "0 open" })
    expect(run("G-6.10", repaired)).toEqual({ found: "3 of 3" })
    expect(retestOf(repaired)).toBe("Passed (TST-06)")
    expect(problems(repaired)).toEqual([])
  })

  it("name five at most", () => {
    const open = (links: string) =>
      Array.from({ length: 8 }, (_, index) => ({
        ...tableOf(sheet[TEST_VS_SPEC], "changeOrders")[0],
        id: `ECO-P6-0${index + 1}`,
        links,
      }))

    const FIVE =
      "Not closed: ECO-P6-01, ECO-P6-02, ECO-P6-03, ECO-P6-04, ECO-P6-05 and 3 more."

    for (const [id, links] of [
      ["G-6.9", "TST-06"],
      ["G-6.10", "DEV-02"],
    ] as const) {
      const { problem } = run(id, {
        ...sheet,
        [TEST_VS_SPEC]: {
          ...sheet[TEST_VS_SPEC]!,
          changeOrders: open(links),
        },
      })

      expect(problem).toContain(FIVE)
    }
  })
})

describe("wrong answers", () => {
  const at = (column: string, message: string) => [
    ["changeOrders", 0, column, message],
  ]

  it.each<[string, JsonObject, string | undefined]>([
    ["the CAD on Pending", { cadRevB: "Pending" }, CAD_FIRST],
    ["the CAD on No", { cadRevB: "No" }, CAD_FIRST],
    ["a test that still fails", { testedAgain: "Yes" }, RETEST_FIRST],
    ["no new test", {}, RETEST_FIRST],
    [
      "a pass",
      { testedAgain: "Yes", links: "DEV-02", regression: "FIT-01" },
      undefined,
    ],
  ])("closed with %s", (_, cells, message) => {
    expect(problems(inOrder(sheet, { ...cells, status: "Closed" }))).toEqual(
      message ? at("status", message) : []
    )
    expect(problems(inOrder(sheet, { ...cells, status: "Open" }))).toEqual([])
  })

  it("say the words of the rules", () => {
    expect(CAD_FIRST).toBe("The CAD must show this change before it is closed.")
    expect(RETEST_FIRST).toBe("Test again, and pass, before this is closed.")
  })

  it("name a pick whose row was removed, and keep one whose row was renamed", () => {
    const renamed = inTest(sheet, "TST-06", { metric: "Overnight wash" })

    expect(problems(renamed)).toEqual([])
    expect(orderOf(renamed).links).toEqual(["TST-06"])

    expect(
      problems(without(sheet, BUILD_SAFETY, "deviations", "DEV-02"))
    ).toEqual([
      ["changeOrders", 1, "links", "DEV-02 is not one of the options"],
    ])
    expect(problems(without(sheet, BUILD_SAFETY, "checks", "FIT-04"))).toEqual([
      ["changeOrders", 2, "regression", "FIT-04 is not one of the options"],
      ["changeOrders", 2, "status", RETEST_FIRST],
    ])
  })

  it("are none in a row nobody has written in, which the check still counts", () => {
    const added: Records = {
      ...passed,
      [TEST_VS_SPEC]: {
        ...passed[TEST_VS_SPEC]!,
        changeOrders: [
          { id: FIRST, cadRevB: "Pending", testedAgain: "No", status: "Open" },
        ],
      },
    }

    expect(problems(added)).toEqual([])
    expect(run("G-6.10", added)).toEqual({
      found: "0 of 1",
      problem: "Not closed: ECO-P6-01.",
    })
  })
})

it("the table locks no cell while the machine is on hold", () => {
  const table = testVsSpec.fields.find(({ key }) => key === "changeOrders")!

  expect(
    table.type === "table" &&
      table.columns.filter(({ lockedWhile }) => lockedWhile !== undefined)
  ).toEqual([])

  const held = { ...sheet, [PROTO_KIT]: prototypeSaved(sampleProtoKit) }

  expect(values(held)).toMatchObject({ ordersClosed: "2 of 3" })
})
