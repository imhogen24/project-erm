import type { JsonObject } from "@imhogen/engine/db/schema"
import { brokenIdPicks } from "@imhogen/engine/tools/registry"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  ADD_DEVIATION,
  CAD_FIRST,
  LOG_HAS_ONE,
  powerOnClearance,
  SAY_WHETHER,
} from "@/lib/build-safety"
import { ABOVE_ZERO, ZERO_OR_MORE } from "@/lib/calculations"
import { WHOLE_NUMBER } from "@/lib/definitive-spec"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues, problemsIn, screensRead } from "@/lib/live-values"
import {
  limitOf,
  startingLimits,
  withUnit,
  type LimitsNow,
} from "@/lib/project-limits"
import { FILES_FIRST } from "@/lib/proto-kit"
import {
  BUILD_SAFETY,
  MASTER_BOM,
  PROTO_KIT,
  TEST_VS_SPEC,
} from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { samplePartsDrawing } from "@/samples/parts"
import {
  prototypeSaved,
  sampleBuildSafety,
  sampleBuildSafetyPassed,
  sampleProtoKit,
  sampleProtoKitPassed,
} from "@/samples/prototype"

import { buildSafety } from "./build-safety"
import { protoKit } from "./proto-kit"

const limits: LimitsNow = { ...startingLimits, prototype_budget_cap: 4500 }

const sheetKit = prototypeSaved(sampleProtoKit)

const sheetSafety = prototypeSaved(sampleBuildSafety)

const kit = prototypeSaved(sampleProtoKitPassed)

const safety: JsonObject = {
  ...prototypeSaved(sampleBuildSafetyPassed),
  buildPhotos: samplePartsDrawing,
}

const changed = (
  payload: JsonObject,
  table: string,
  id: string,
  cells: JsonObject
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const without = (payload: JsonObject, table: string, id: string) => ({
  ...payload,
  [table]: tableOf(payload, table).filter((row) => row.id !== id),
})

// As Add row leaves it.
const untouchedDeviation: JsonObject = {
  id: "DEV-06",
  cadSynced: "Pending",
  status: "Open",
}

const kitTotals = (payload: JsonObject, now = limits) =>
  liveValues(PROTO_KIT, payload, { limits: now, records: {} })!

const safetyTotals = (payload: JsonObject, ofKit: JsonObject = kit) =>
  liveValues(BUILD_SAFETY, payload, {
    limits,
    records: { [PROTO_KIT]: ofKit },
  })!

const run = (
  id: string,
  {
    ofKit = kit,
    ofSafety = safety,
    now = limits,
  }: {
    ofKit?: JsonObject
    ofSafety?: JsonObject
    now?: LimitsNow
  } = {}
) =>
  gateOf("02F")
    .checks.find((check) => check.id === id)!
    .run({
      records: { [PROTO_KIT]: ofKit, [BUILD_SAFETY]: ofSafety },
      limits: now,
    })

describe("the kits", () => {
  it("have the totals of the sheet", () => {
    expect(kitTotals(sheetKit)).toMatchObject({
      kitsCertified: "6 of 6",
      kitsKitted: "6 of 6",
      pieces: "6",
      kitCost: "GHS 4,280",
      budgetCap: "GHS 4,500",
      budgetLeft: "GHS 220 left",
    })
  })

  it.each([
    [980, "GHS 4,280", "GHS 220 left", undefined, "220 below the cap"],
    [1200, "GHS 4,500", "0 left", undefined, undefined],
    [
      1201,
      "GHS 4,501",
      "GHS 1 over",
      "The kits cost GHS 4,501, GHS 1 over the prototype budget cap.",
      undefined,
    ],
  ])(
    "with the motor kit at %d cost %s, %s",
    (cost, total, left, problem, note) => {
      const payload = changed(kit, "kits", "SRC-04", { cost })

      expect(kitTotals(payload)).toMatchObject({
        kitCost: total,
        budgetLeft: left,
      })

      const { found, ...said } = run("G-6.1", { ofKit: payload })

      expect(found).toBe(total)
      expect(said.problem).toBe(problem)
      expect(said.note).toBe(note)
    }
  )

  it("add up decimals without what floating point leaves behind", () => {
    const payload = changed(
      changed(kit, "kits", "SRC-04", { cost: 1199.9 }),
      "kits",
      "SRC-05",
      { cost: 470.1 }
    )

    expect(kitTotals(payload).budgetLeft).toBe("0 left")
    expect(run("G-6.1", { ofKit: payload }).problem).toBeUndefined()
  })

  it("fail while the cap is not set, and while no kit is complete", () => {
    expect(
      run("G-6.1", { now: { ...limits, prototype_budget_cap: null } }).problem
    ).toBe(
      "The prototype budget cap is not set. Ask your supervisor to set it."
    )
    expect(
      kitTotals(kit, { ...limits, prototype_budget_cap: null })
    ).toMatchObject({ budgetCap: "Not set", budgetLeft: "Not set" })
    expect(run("G-6.1", { ofKit: {} })).toEqual({
      found: "GHS 0",
      problem: "No kit is complete yet.",
    })
  })

  it.each<[string, JsonObject]>([
    ["not certified", { certified: "No" }],
    ["certificates still pending", { certified: "Pending" }],
    ["only ordered", { status: "Ordered" }],
    ["without a part", { parts: "" }],
    ["without a tier", { tier: "" }],
    ["half a piece", { quantity: 1.5 }],
    ["no piece", { quantity: 0 }],
    ["a cost below 0", { cost: -1 }],
  ])("are not ready when one is %s", (_, cells) => {
    expect(
      run("G-6.2", { ofKit: changed(kit, "kits", "SRC-03", cells) })
    ).toEqual({ found: "5 of 6", problem: "Not ready: SRC-03." })
  })

  it("are all ready, may cost nothing, and too few are said first", () => {
    expect(run("G-6.2")).toEqual({ found: "6 of 6" })
    expect(
      run("G-6.2", { ofKit: changed(kit, "kits", "SRC-06", { cost: 0 }) })
        .problem
    ).toBeUndefined()

    const few = without(kit, "kits", "SRC-06")

    expect(run("G-6.2", { ofKit: few })).toEqual({
      found: "5 of 5",
      problem: "5 of 6 kits.",
    })
    expect(
      run("G-6.2", {
        ofKit: changed(few, "kits", "SRC-01", { status: "Ordered" }),
      }).problem
    ).toBe("5 of 6 kits. Not ready: SRC-01.")
  })

  it("leave an unfinished kit out of the sums, and count an untouched one as the check does", () => {
    const payload = {
      ...changed(kit, "kits", "SRC-04", { tier: "" }),
    }

    expect(kitTotals(payload)).toMatchObject({
      kitsCertified: "5 of 6",
      kitsKitted: "5 of 6",
      pieces: "5",
      kitCost: "GHS 3,300",
    })

    const untouched = {
      ...kit,
      kits: [
        ...tableOf(kit, "kits"),
        { id: "SRC-07", certified: "Pending", status: "Pending" },
      ],
    }

    expect(kitTotals(untouched)).toMatchObject({
      kitsCertified: "6 of 7",
      kitsKitted: "6 of 7",
      kitCost: "GHS 4,280",
    })
    expect(run("G-6.2", { ofKit: untouched }).found).toBe("6 of 7")
  })
})

describe("the build traveler", () => {
  it("has the totals of the sheet", () => {
    expect(kitTotals(sheetKit)).toMatchObject({
      filesReady: "6 of 6",
      stepsComplete: "5 of 6",
      estimatedHours: "39",
      actualHours: "41",
      maxHours: "50",
      hoursLeft: "9 h left",
    })
    expect(run("G-6.3", { ofKit: sheetKit })).toEqual({
      found: "5 of 6",
      problem: "Not complete: TRV-06.",
    })
  })

  it.each([
    [4, "9 h left", { found: "41 h", note: "9 below the maximum" }],
    [13, "0 left", { found: "50 h" }],
    [
      15,
      "2 h over",
      {
        found: "52 h",
        problem:
          "The build took 52 h, 2 h over the maximum. Ask your supervisor to raise it.",
      },
    ],
  ])("with %d hours for the last step has %s", (actualHours, left, result) => {
    const payload = changed(kit, "steps", "TRV-06", { actualHours })

    expect(kitTotals(payload).hoursLeft).toBe(left)
    expect(run("G-6.4", { ofKit: payload })).toEqual(result)
  })

  it("fails a maximum of 40, one that is not set, and a build nobody timed", () => {
    expect(
      run("G-6.4", { now: { ...limits, max_build_hours: 40 } }).problem
    ).toBe(
      "The build took 41 h, 1 h over the maximum. Ask your supervisor to raise it."
    )
    expect(
      run("G-6.4", { now: { ...limits, max_build_hours: null } }).problem
    ).toBe(
      "The maximum build hours are not set. Ask your supervisor to set them."
    )
    expect(run("G-6.4", { ofKit: {} })).toEqual({
      found: "0 h",
      problem: "No build step is filled in completely yet.",
    })
  })

  it.each<[string, JsonObject]>([
    ["without its files", { filesReady: "No" }],
    ["still in progress", { status: "In Progress" }],
    ["not started", { status: "Not Started" }],
    ["without an owner", { owner: "" }],
    ["with no actual hours", { actualHours: 0 }],
    ["without a hold point", { holdPoint: " " }],
  ])("has a step that is not done %s", (_, cells) => {
    expect(
      run("G-6.3", { ofKit: changed(kit, "steps", "TRV-02", cells) })
    ).toEqual({ found: "5 of 6", problem: "Not complete: TRV-02." })
  })

  it("passes with six done, and says too few first", () => {
    expect(run("G-6.3")).toEqual({ found: "6 of 6" })
    expect(
      run("G-6.3", { ofKit: without(sheetKit, "steps", "TRV-01") }).problem
    ).toBe("5 of 6 steps. Not complete: TRV-06.")
  })
})

describe("the deviations", () => {
  it("have the totals of the sheet", () => {
    expect(safetyTotals(sheetSafety, sheetKit)).toMatchObject({
      deviationsCount: "5",
      inCad: "4 of 5",
      openDeviations: "1",
      checksPassed: "5 of 5",
      stepsComplete: "5 of 6",
      openSevere: "1",
      powerOn: "Hold power-on",
    })
    expect(run("G-6.5", { ofSafety: sheetSafety })).toEqual({
      found: "4 of 5",
      problem: "Not closed: DEV-02.",
    })
    expect(run("G-6.5")).toEqual({ found: "5 of 5" })
  })

  it.each<[string, JsonObject]>([
    ["not in the CAD", { cadSynced: "No" }],
    ["still open", { status: "Open" }],
    ["not complete", { observation: "" }],
  ])("are open while one is %s, whatever its status", (_, cells) => {
    const payload = changed(safety, "deviations", "DEV-01", cells)

    expect(run("G-6.5", { ofSafety: payload }).problem).toBe(
      "Not closed: DEV-01."
    )
    expect(safetyTotals(payload).openDeviations).toBe("1")
  })

  it("may be none once somebody said so, and the question must be answered", () => {
    expect(
      run("G-6.5", { ofSafety: { ...safety, differs: "No", deviations: [] } })
    ).toEqual({ found: "None" })
    expect(
      run("G-6.5", { ofSafety: { ...safety, differs: "", deviations: [] } })
    ).toEqual({ found: "None", problem: SAY_WHETHER })
    expect(
      run("G-6.5", { ofSafety: { ...safety, differs: "Yes", deviations: [] } })
    ).toEqual({ found: "None", problem: ADD_DEVIATION })
    expect(SAY_WHETHER).toBe(
      "Say whether the machine differs from its drawings."
    )
  })

  it("names five at most", () => {
    const open = {
      ...safety,
      deviations: Array.from({ length: 8 }, (_, index) => ({
        ...tableOf(safety, "deviations")[0],
        id: `DEV-0${index + 1}`,
        status: "Open",
      })),
    }

    expect(run("G-6.5", { ofSafety: open }).problem).toBe(
      "Not closed: DEV-01, DEV-02, DEV-03, DEV-04, DEV-05 and 3 more."
    )
  })
})

describe("the safety checks", () => {
  it.each([
    [{ result: "Pass" }, "Cleared"],
    [{ result: "Fail" }, "Hold"],
    [{ result: "Pending" }, "Hold"],
    [{ result: "Pass", measured: "" }, "Hold"],
  ])("with %j is %s", (cells, clearance) => {
    const payload = changed(safety, "checks", "FIT-02", cells)
    const isCleared = clearance === "Cleared"

    expect(tableOf(safetyTotals(payload), "checks")[1]).toEqual({ clearance })
    expect(run("G-6.6", { ofSafety: payload })).toEqual(
      isCleared
        ? { found: "5 of 5" }
        : { found: "4 of 5", problem: "Not passed: FIT-02." }
    )
  })

  it("says too few first", () => {
    expect(
      run("G-6.6", { ofSafety: without(safety, "checks", "FIT-05") })
    ).toEqual({ found: "4 of 4", problem: "4 of 5 checks." })
  })
})

describe("the power-on clearance", () => {
  const severity = (level: string) =>
    changed(safety, "deviations", "DEV-02", { severity: level, status: "Open" })

  const failed = changed(safety, "checks", "FIT-02", { result: "Fail" })

  it.each<[string, JsonObject, JsonObject, string | undefined]>([
    ["everything passed", kit, safety, undefined],
    ["a step to go", sheetKit, safety, "Not complete: TRV-06."],
    ["a major deviation", kit, severity("Major"), "Not closed: DEV-02."],
    ["a critical deviation", kit, severity("Critical"), "Not closed: DEV-02."],
    ["one without a severity", kit, severity(""), "Not closed: DEV-02."],
    ["a minor deviation", kit, severity("Minor"), undefined],
    ["a failed check", kit, failed, "Not passed: FIT-02."],
    [
      "the sheet",
      sheetKit,
      sheetSafety,
      "Not complete: TRV-06. Not closed: DEV-02.",
    ],
    ["the question open", kit, { ...safety, differs: "" }, SAY_WHETHER],
    [
      "Yes and an empty log",
      kit,
      { ...safety, differs: "Yes", deviations: [] },
      ADD_DEVIATION,
    ],
    [
      "Yes and only an untouched deviation",
      kit,
      { ...safety, differs: "Yes", deviations: [untouchedDeviation] },
      "Not closed: DEV-06. Add the deviation below.",
    ],
    [
      "No and an empty log",
      kit,
      { ...safety, differs: "No", deviations: [] },
      undefined,
    ],
    [
      "too few steps",
      without(kit, "steps", "TRV-06"),
      safety,
      "5 of 6 build steps.",
    ],
    [
      "too few checks",
      kit,
      without(safety, "checks", "FIT-05"),
      "4 of 5 safety checks.",
    ],
  ])("with %s", (_, ofKit, ofSafety, missing) => {
    expect(
      powerOnClearance({ [PROTO_KIT]: ofKit, [BUILD_SAFETY]: ofSafety })
    ).toEqual(
      missing === undefined
        ? { isCleared: true }
        : { isCleared: false, missing }
    )
    expect(safetyTotals(ofSafety, ofKit).powerOn).toBe(
      missing === undefined ? "Cleared for powered test" : "Hold power-on"
    )
  })

  it("is held by a row nobody wrote in, and every count shows that row", () => {
    const ofKit = {
      ...kit,
      steps: [
        ...tableOf(kit, "steps"),
        { id: "TRV-07", filesReady: "No", status: "Not Started" },
      ],
    }

    const ofSafety = {
      ...safety,
      deviations: [...tableOf(safety, "deviations"), untouchedDeviation],
      checks: [
        ...tableOf(safety, "checks"),
        { id: "FIT-06", result: "Pending" },
      ],
    }

    expect(kitTotals(ofKit)).toMatchObject({
      filesReady: "6 of 7",
      stepsComplete: "6 of 7",
    })
    expect(safetyTotals(ofSafety, ofKit)).toMatchObject({
      deviationsCount: "6",
      inCad: "5 of 6",
      openDeviations: "1",
      checksPassed: "5 of 6",
      stepsComplete: "6 of 7",
      openSevere: "1",
      powerOn: "Hold power-on",
    })
    expect(run("G-6.3", { ofKit }).found).toBe("6 of 7")
    expect(run("G-6.5", { ofSafety }).found).toBe("5 of 6")
    expect(run("G-6.6", { ofSafety }).found).toBe("5 of 6")
    expect(
      powerOnClearance({ [PROTO_KIT]: ofKit, [BUILD_SAFETY]: ofSafety }).missing
    ).toBe("Not passed: FIT-06. Not complete: TRV-07. Not closed: DEV-06.")
  })

  it("holds while nothing is saved, and counts to the least number", () => {
    expect(powerOnClearance({}).isCleared).toBe(false)
    expect(safetyTotals({}, {})).toMatchObject({
      checksPassed: "0 of 5",
      stepsComplete: "0 of 6",
      openSevere: "0",
      powerOn: "Hold power-on",
    })
    expect(safetyTotals(without(safety, "checks", "FIT-05")).checksPassed).toBe(
      "4 of 5"
    )
  })
})

describe("what is wrong", () => {
  const at = (field: string, row: number, column: string, message: string) => [
    { field, row, column, message },
  ]

  it.each<[JsonObject, ReturnType<typeof at>]>([
    [{ quantity: 1.5 }, at("kits", 2, "quantity", WHOLE_NUMBER)],
    [{ quantity: 0 }, at("kits", 2, "quantity", ABOVE_ZERO)],
    [{ quantity: -1.5 }, at("kits", 2, "quantity", ABOVE_ZERO)],
    [{ cost: -1 }, at("kits", 2, "cost", ZERO_OR_MORE)],
    [{ cost: 0 }, []],
  ])("in a kit with %j", (cells, expected) => {
    expect(
      problemsIn(PROTO_KIT, changed(kit, "kits", "SRC-03", cells))
    ).toEqual(expected)
  })

  it.each<[JsonObject, ReturnType<typeof at>]>([
    [{ estimatedHours: 0 }, at("steps", 1, "estimatedHours", ABOVE_ZERO)],
    [{ actualHours: -2 }, at("steps", 1, "actualHours", ABOVE_ZERO)],
    [{ filesReady: "No" }, at("steps", 1, "status", FILES_FIRST)],
    [
      { filesReady: "No", status: "In Progress" },
      at("steps", 1, "status", FILES_FIRST),
    ],
    [{ filesReady: "No", status: "Not Started" }, []],
    [{ status: "In Progress" }, []],
  ])("in a step with %j", (cells, expected) => {
    expect(
      problemsIn(PROTO_KIT, changed(kit, "steps", "TRV-02", cells))
    ).toEqual(expected)
    expect(FILES_FIRST).toBe(
      "The drawing files must be ready before this step starts."
    )
  })

  it.each<[string, ReturnType<typeof at>]>([
    ["Pending", at("deviations", 1, "status", CAD_FIRST)],
    ["No", at("deviations", 1, "status", CAD_FIRST)],
    ["Yes", []],
  ])("in a closed deviation with the CAD on %s", (cadSynced, expected) => {
    expect(
      problemsIn(
        BUILD_SAFETY,
        changed(safety, "deviations", "DEV-02", { cadSynced })
      )
    ).toEqual(expected)
    expect(CAD_FIRST).toBe("The CAD must show this change before it is closed.")
  })

  it("in the answer to the question", () => {
    const said = (differs: string, deviations = safety.deviations!) =>
      problemsIn(BUILD_SAFETY, { ...safety, differs, deviations }).map(
        ({ field, message }) => [field, message]
      )

    expect(said("Yes", [])).toEqual([["differs", "Add the deviation below."]])
    expect(said("No")).toEqual([["differs", "The log below has a deviation."]])
    expect([ADD_DEVIATION, LOG_HAS_ONE]).toEqual([
      "Add the deviation below.",
      "The log below has a deviation.",
    ])
    expect(said("Yes")).toEqual([])
    expect(said("No", [])).toEqual([])
    expect(said("", [])).toEqual([])
  })

  // As the page has them: with the parts of the parts list in the pick lists.
  const offering = (tool: ToolDefinition, parts: string[]): ToolDefinition => ({
    ...tool,
    fields: tool.fields.map((field) =>
      field.type === "table"
        ? {
            ...field,
            columns: field.columns.map((column) =>
              column.type === "select" && column.optionsFrom
                ? { ...column, options: parts }
                : column
            ),
          }
        : field
    ),
  })

  const parts = Array.from(
    { length: 18 },
    (_, index) => `BOM-${String(index + 1).padStart(2, "0")}: A part`
  )

  it("in a pick whose part was removed, until it is changed", () => {
    expect(typedProblems(PROTO_KIT, kit, offering(protoKit, parts))).toEqual([])
    expect(
      typedProblems(PROTO_KIT, kit, offering(protoKit, parts.slice(0, 17)))
    ).toEqual([
      expect.objectContaining({ field: "kits", row: 5, column: "parts" }),
    ])
    expect(
      typedProblems(
        BUILD_SAFETY,
        safety,
        offering(
          buildSafety,
          parts.filter((part) => !part.startsWith("BOM-12"))
        )
      )
    ).toEqual([
      expect.objectContaining({ field: "deviations", row: 1, column: "part" }),
    ])
  })

  it("in a table with too few rows, but not on a new screen", () => {
    const least = (tool: ToolDefinition, id: string, payload: JsonObject) =>
      typedProblems(id, payload, offering(tool, parts))

    expect(least(protoKit, PROTO_KIT, without(kit, "kits", "SRC-06"))).toEqual([
      { field: "kits", message: "Add at least 6 rows." },
    ])
    expect(least(protoKit, PROTO_KIT, without(kit, "steps", "TRV-06"))).toEqual(
      [{ field: "steps", message: "Add at least 6 rows." }]
    )
    expect(
      least(buildSafety, BUILD_SAFETY, without(safety, "checks", "FIT-05"))
    ).toEqual([{ field: "checks", message: "Add at least 5 rows." }])
    expect(
      least(protoKit, PROTO_KIT, {
        kits: Array.from({ length: 6 }, () => ({
          certified: "Pending",
          status: "Pending",
        })),
        steps: Array.from({ length: 6 }, () => ({
          filesReady: "No",
          status: "Not Started",
        })),
      })
    ).toEqual([])
  })
})

describe("the definitions", () => {
  const table = (tool: ToolDefinition, key: string) =>
    tool.fields.find((field) => field.key === key)

  it("open on 6, 6, no and 5 rows, and ask before removing", () => {
    expect(table(protoKit, "kits")).toMatchObject({
      startsWithRow: 6,
      leastRows: 6,
      confirmRemove: true,
    })
    expect(table(protoKit, "steps")).toMatchObject({
      startsWithRow: 6,
      leastRows: 6,
      confirmRemove: true,
      movableRows: true,
    })
    expect(table(buildSafety, "checks")).toMatchObject({
      startsWithRow: 5,
      leastRows: 5,
      confirmRemove: true,
    })

    const log = table(buildSafety, "deviations")

    expect(log).toMatchObject({ confirmRemove: true })
    expect(log).not.toHaveProperty("startsWithRow")
    expect(log).not.toHaveProperty("leastRows")
    expect(table(buildSafety, "buildPhotos")).toMatchObject({
      type: "drawing",
      required: true,
    })
  })

  it("read P6.1 on P6.2, pick from Master BOM, and pick IDs that exist", () => {
    expect(screensRead(BUILD_SAFETY)).toEqual([PROTO_KIT])

    for (const [tool, key, column] of [
      [protoKit, "kits", "parts"],
      [buildSafety, "deviations", "part"],
    ] as const) {
      expect(table(tool, key)).toMatchObject({
        columns: expect.arrayContaining([
          expect.objectContaining({
            key: column,
            optionsFrom: [expect.objectContaining({ tool: MASTER_BOM })],
          }),
        ]),
      })
    }

    expect(brokenIdPicks(registeredTools)).toEqual([])
  })

  it("show hours after their number", () => {
    expect(withUnit(limitOf("max_build_hours"), 50)).toBe("50 h")
    expect(startingLimits).toMatchObject({
      max_build_hours: 50,
      prototype_budget_cap: null,
    })
  })

  it("never excuse a check of the kit, the build or the safety", () => {
    expect(
      gateOf("02F").checks.map(({ id, mayStillFail = false }) => [
        id,
        mayStillFail,
      ])
    ).toEqual([
      ["G-6.1", false],
      ["G-6.2", false],
      ["G-6.3", false],
      ["G-6.4", false],
      ["G-6.5", false],
      ["G-6.6", false],
      ["G-6.7", false],
      // Only the one over all tests, and the one over the repairs of failed ones.
      ["G-6.8", true],
      ["G-6.9", true],
      ["G-6.10", false],
    ])
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it.each(["production", "test"])(
    "(%s) the three screens, ten checks and five release rows are there",
    async (environment) => {
      vi.stubEnv("NODE_ENV", environment)
      vi.resetModules()

      const { allTools } = await import("@/workbooks")
      const { workbookTools } = await import("@/server/workbook-tools")
      const gates = await import("@/lib/gates")
      const screens = [PROTO_KIT, BUILD_SAFETY, TEST_VS_SPEC]

      expect(
        allTools.flatMap(({ id, workbook }) => (workbook === "02F" ? [id] : []))
      ).toEqual(screens)
      expect(workbookTools["02F"]).toEqual(screens)

      const { checks, releases, signsFor } = gates.gateOf("02F")

      expect(checks.map(({ id }) => id)).toEqual(
        Array.from({ length: 10 }, (_, index) => `G-6.${index + 1}`)
      )
      expect(
        releases.map(({ id, deliverable, owner }) => [id, deliverable, owner])
      ).toEqual([
        ["REL-01", "Prototype Build Traveler & Material Certs", "TE"],
        ["REL-02", "Assembly Deviation & Pre-Test Safety Audit", "TE"],
        ["REL-03", "Functional Test Data & Trial Report", "TE"],
        ["REL-04", "Updated Rev B CAD & Drawing Redline Pack", "CA"],
        [
          "REL-05",
          "Prototype Evaluation Report (D187), ready for the supervisor",
          "TE",
        ],
      ])
      expect(signsFor).toEqual({
        PL: "Build traveler, safety checks and evaluation report",
        CA: "Deviations and Rev B drawings",
        TE: "Tests against the specification, and trials",
      })
    }
  )
})
