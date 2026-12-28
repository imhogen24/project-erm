import type { JsonObject } from "@imhogen/engine/db/schema"
import { brokenIdPicks } from "@imhogen/engine/tools/registry"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import {
  IS_SAFETY,
  LEAVE_EMPTY,
  NOT_CLEARED,
  TYPE_FOUND,
  TYPE_MEASURED,
} from "@/lib/prototype-tests"
import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import {
  prototypeSaved,
  sampleBuildSafety,
  sampleBuildSafetyPassed,
  sampleProtoKit,
  sampleProtoKitPassed,
  sampleTestedSpec,
  sampleTests,
  sampleTestsOfSheet,
  sampleTestsPlanned,
} from "@/samples/prototype"

import { testVsSpec } from "./test-vs-spec"

const spec = (id: string, cells: JsonObject): JsonObject => ({
  id,
  property: "Pr1 Function",
  parameter: "A number",
  unit: "mm",
  ...cells,
})

// The specifications of the sample, and one of each other kind of target.
const specifications: JsonObject[] = [
  ...tableOf(sampleTestedSpec, "specifications"),
  spec("DS-901", { comparison: "Between", target: 40, upTo: 120 }),
  spec("DS-902", { comparison: "Exactly", target: 1350, unit: "rpm" }),
  spec("DS-903", { comparison: "Is", targetText: "AISI 304" }),
  spec("DS-904", {}),
]

const saved = (tests: JsonObject): JsonObject => ({
  ...prototypeSaved(tests),
  specifications,
})

const passed = saved(sampleTests())

const sheet = saved(sampleTestsOfSheet)

const cleared = {
  [PROTO_KIT]: prototypeSaved(sampleProtoKitPassed),
  [BUILD_SAFETY]: prototypeSaved(sampleBuildSafetyPassed),
}

const onHold = {
  [PROTO_KIT]: prototypeSaved(sampleProtoKit),
  [BUILD_SAFETY]: prototypeSaved(sampleBuildSafety),
}

const changed = (
  id: string,
  cells: JsonObject,
  payload = passed
): JsonObject => ({
  ...payload,
  tests: tableOf(payload, "tests").map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

// Its first `count` tests.
const only = (count: number, payload = passed): JsonObject => ({
  ...payload,
  tests: tableOf(payload, "tests").slice(0, count),
})

const values = (
  payload: JsonObject,
  records: Record<string, JsonObject | undefined> = cleared
) => liveValues(TEST_VS_SPEC, payload, { limits: startingLimits, records })!

const run = (id: string, payload?: JsonObject) =>
  gateOf("02F")
    .checks.find((check) => check.id === id)!
    .run({ records: { [TEST_VS_SPEC]: payload }, limits: startingLimits })

const failed = (payload: JsonObject) =>
  gateOf("02F").failedTests!({
    records: { [TEST_VS_SPEC]: payload },
    limits: startingLimits,
  })

const problems = (
  payload: JsonObject,
  tool: Pick<ToolDefinition, "fields"> = testVsSpec
) =>
  typedProblems(TEST_VS_SPEC, payload, tool, {
    limits: startingLimits,
    records: cleared,
  })
    // Their options are filled in by the page. The change orders have their own tests.
    .filter(({ field, column }) => field === "tests" && column !== "spec")
    .map(({ row, column, message }) => [row, column, message])

const empty = { measured: null, resultText: "", meets: "" }

describe("the result of a test", () => {
  it.each<[string, JsonObject, string, string]>([
    ["DS-001", { ran: "Run", measured: 168 }, "At least 150 kg/hr", "Pass"],
    ["DS-001", { ran: "Run", measured: 150 }, "At least 150 kg/hr", "Pass"],
    ["DS-001", { ran: "Run", measured: 149.9 }, "At least 150 kg/hr", "Fail"],
    ["DS-010", { ran: "Run", measured: 2.3 }, "At most 3 s", "Pass"],
    ["DS-010", { ran: "Run", measured: 3.01 }, "At most 3 s", "Fail"],
    ["DS-023", { ran: "Run", measured: 0 }, "At most 0 drops/min", "Pass"],
    ["DS-901", { ran: "Run", measured: 40 }, "Between 40 and 120 mm", "Pass"],
    ["DS-901", { ran: "Run", measured: 121 }, "Between 40 and 120 mm", "Fail"],
    ["DS-902", { ran: "Run", measured: 1350 }, "Exactly 1350 rpm", "Pass"],
    ["DS-902", { ran: "Run", measured: 1349 }, "Exactly 1350 rpm", "Fail"],
    [
      "DS-903",
      { ran: "Run", resultText: "AISI 304", meets: "Yes" },
      "AISI 304",
      "Pass",
    ],
    [
      "DS-903",
      { ran: "Run", resultText: "AISI 430", meets: "No" },
      "AISI 304",
      "Fail",
    ],
    ["DS-903", { ran: "Run", meets: "Yes" }, "AISI 304", "Pending"],
    ["DS-903", { ran: "Run", resultText: "AISI 304" }, "AISI 304", "Pending"],
    ["DS-001", { ran: "Not run" }, "At least 150 kg/hr", "Not run"],
    ["DS-903", { ran: "Not run" }, "AISI 304", "Not run"],
    ["DS-001", { ran: "Run" }, "At least 150 kg/hr", "Pending"],
    ["DS-001", { ran: "Not yet" }, "At least 150 kg/hr", "Pending"],
    [
      "DS-001",
      { ran: "Not yet", measured: 168 },
      "At least 150 kg/hr",
      "Pending",
    ],
    ["", { ran: "Run", measured: 168 }, "-", "Pending"],
    ["DS-999", { ran: "Run", measured: 168 }, "-", "Pending"],
    ["DS-904", { ran: "Run", measured: 168 }, "-", "Pending"],
  ])("against %s, %j is %s: %s", (id, cells, target, result) => {
    const payload = changed("TST-02", { ...empty, spec: id, ...cells })

    expect(tableOf(values(payload), "tests")[1]).toEqual({ target, result })
  })

  it("is added up as on the sheet", () => {
    expect(values(sheet)).toMatchObject({
      passed: "5 of 6",
      passRate: "83.3%",
      failed: "1",
      notRun: "0",
    })
    expect(values(changed("TST-06", { ran: "Not run" }))).toMatchObject({
      passed: "5 of 6",
      failed: "0",
      notRun: "1",
    })
  })

  it("has no rate for an empty table", () => {
    const opened = Array.from({ length: 6 }, () => ({ ran: "Not yet" }))

    expect(values({ tests: [], specifications })).toMatchObject({
      passed: "0 of 0",
      passRate: "-",
    })
    expect(values({ tests: opened, specifications })).toMatchObject({
      passed: "0 of 6",
      passRate: "-",
    })
  })
})

describe("the power lock", () => {
  it("holds a reason while the machine is on hold, and is empty once it is cleared", () => {
    expect(values(passed, onHold)).toMatchObject({
      powerOn: "Hold power-on. Not complete: TRV-06. Not closed: DEV-02.",
      powerLock: NOT_CLEARED,
      // What is there stays.
      passed: "6 of 6",
    })
    expect(values(passed)).toMatchObject({
      powerOn: "Cleared for powered test",
      powerLock: "",
    })
    expect(values(passed, {})).toMatchObject({ powerLock: NOT_CLEARED })
  })

  it("locks the four cells of a result, and no other", () => {
    const table = testVsSpec.fields.find(({ key }) => key === "tests")!

    expect(
      table.type === "table" &&
        table.columns.flatMap(({ key, lockedWhile }) =>
          lockedWhile === "powerLock" ? [key] : []
        )
    ).toEqual(["ran", "measured", "resultText", "meets"])
  })
})

describe("the checks", () => {
  it("pass and fail as in the sheet's sample", () => {
    expect(run("G-6.7", sheet)).toEqual({ found: "6 of 6" })
    expect(run("G-6.8", sheet)).toEqual({
      found: "5 of 6",
      problem: "Not passed: TST-06.",
    })
    expect(run("G-6.8", passed)).toEqual({ found: "6 of 6" })
  })

  it.each<[string, JsonObject]>([
    ["on Not yet", { ran: "Not yet" }],
    ["run and not measured", { measured: null }],
    ["without its observations", { observations: " " }],
    ["without a kind", { kind: "" }],
    ["of a removed specification", { spec: "DS-999" }],
    [
      "not run, of a removed specification",
      { ...empty, spec: "DS-999", ran: "Not run" },
    ],
  ])("name a test %s", (_, cells) => {
    expect(run("G-6.7", changed("TST-03", cells))).toEqual({
      found: "5 of 6",
      problem: "Not reported: TST-03.",
    })
  })

  it("take one that was not run as reported, and not as passed", () => {
    const notRun = changed("TST-03", { ...empty, ran: "Not run" })

    expect(run("G-6.7", notRun)).toEqual({ found: "6 of 6" })
    expect(run("G-6.8", notRun)).toEqual({
      found: "5 of 6",
      problem: "Not passed: TST-03.",
    })
  })

  it("say too few rows first, and name five at most", () => {
    for (const id of ["G-6.7", "G-6.8"]) {
      expect(run(id, only(5))).toEqual({
        found: "5 of 5",
        problem: "5 of 6 tests.",
      })
      expect(run(id)).toEqual({ found: "0 of 0", problem: "0 of 6 tests." })
    }

    expect(
      run("G-6.7", only(5, changed("TST-02", { ran: "Not yet" }))).problem
    ).toBe("5 of 6 tests. Not reported: TST-02.")
    expect(run("G-6.8", saved(sampleTestsPlanned)).problem).toBe(
      "Not passed: TST-01, TST-02, TST-03, TST-04, TST-05 and 1 more."
    )
  })
})

describe("the failed tests", () => {
  it("are those on Fail and Not run, in the order of the table, whatever their kind", () => {
    const payload = changed(
      "TST-04",
      { ...empty, ran: "Not run" },
      changed(
        "TST-02",
        { ...empty, spec: "DS-903", resultText: "AISI 430", meets: "No" },
        changed("TST-01", { ran: "Not yet" }, sheet)
      )
    )

    expect(failed(payload)).toEqual([
      {
        id: "TST-02",
        name: "Continuous Grating Throughput",
        kind: "Performance",
        needed: "AISI 304",
        found: "AISI 430",
        screen: TEST_VS_SPEC,
      },
      {
        id: "TST-04",
        name: "E-Stop Coast-Down Stop Time",
        kind: "Safety",
        needed: "At most 3 s",
        screen: TEST_VS_SPEC,
      },
      {
        id: "TST-06",
        name: "20-Hr Washdown & Hopper Seal",
        kind: "Performance",
        needed: "At most 0 drops/min",
        found: "4 drops/min",
        screen: TEST_VS_SPEC,
      },
    ])
    expect(failed(passed)).toEqual([])
  })

  it("count as safety when their specification does, whatever was picked, and until somebody picks", () => {
    const kindOf = (id: string, kind: string) =>
      failed(changed(id, { measured: 400, kind })).map((test) => test.kind)

    expect(kindOf("TST-04", "Performance")).toEqual(["Safety"])
    expect(kindOf("TST-03", "")).toEqual(["Safety"])
    expect(kindOf("TST-03", "Performance")).toEqual(["Performance"])
    // Nobody can tell any more what a removed specification was.
    expect(
      failed(
        changed("TST-03", {
          ...empty,
          spec: "DS-999",
          ran: "Not run",
          kind: "Performance",
        })
      ).map((test) => test.kind)
    ).toEqual(["Safety"])
  })
})

describe("wrong answers", () => {
  it.each<[string, string, JsonObject, [string, string][]]>([
    ["a safety test", "TST-04", { kind: "Performance" }, [["kind", IS_SAFETY]]],
    ["no number", "TST-02", { measured: null }, [["measured", TYPE_MEASURED]]],
    [
      "no words and no answer",
      "TST-02",
      { ...empty, spec: "DS-903" },
      [
        ["resultText", TYPE_FOUND],
        ["meets", TYPE_FOUND],
      ],
    ],
    [
      "no answer",
      "TST-02",
      { ...empty, spec: "DS-903", resultText: "AISI 304" },
      [["meets", TYPE_FOUND]],
    ],
    [
      "words for a number",
      "TST-02",
      { resultText: "Fast", meets: "Yes" },
      [
        ["resultText", LEAVE_EMPTY],
        ["meets", LEAVE_EMPTY],
      ],
    ],
    [
      "a number for words",
      "TST-02",
      { spec: "DS-903", measured: 0, resultText: "AISI 304", meets: "Yes" },
      [["measured", LEAVE_EMPTY]],
    ],
  ])("%s", (_, id, cells, wrong) => {
    expect(problems(changed(id, cells))).toEqual(
      wrong.map(([column, message]) => [
        Number(id.slice(-1)) - 1,
        column,
        message,
      ])
    )
  })

  it("are none on a finished screen, on a planned test or on one that was not run", () => {
    expect(problems(passed)).toEqual([])
    expect(problems(sheet)).toEqual([])
    expect(problems(saved(sampleTestsPlanned))).toEqual([])
    expect(problems(changed("TST-02", { ...empty, ran: "Not run" }))).toEqual(
      []
    )
  })

  it("say when there are too few rows, and that a specification was removed", () => {
    expect(problems(only(5))).toEqual([
      [undefined, undefined, "Add at least 6 rows."],
    ])
    expect(
      typedProblems(
        TEST_VS_SPEC,
        changed("TST-02", { spec: "DS-999" }),
        testVsSpec
      ).map(({ message }) => message)
    ).toContain("DS-999 is not one of the options")
  })
})

it("picks specifications by an ID that exists", () => {
  expect(brokenIdPicks(registeredTools)).toEqual([])
})
