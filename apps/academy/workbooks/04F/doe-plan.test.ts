import type { JsonObject } from "@imhogen/engine/db/schema"
import { gridCellKey, itemGridOf } from "@imhogen/engine/fields/item-grid"
import { cellLabel, isUsed } from "@imhogen/engine/fields/used-cells"
import { withIdsGivenBy } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { limitedRowProblems, withLimitedRows } from "@/lib/limited-rows"
import {
  limitFieldsOf,
  limitsOfRoute,
  startingLimits,
  type LimitsNow,
} from "@/lib/project-limits"
import type { TestPlanState } from "@/lib/test-plan"
import { DOE_PLAN } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import {
  sampleDoePlan,
  sampleDoePlanSaved,
} from "@/scripts/db/seed-experiments"
import { planHashOf } from "@/server/test-plan/plan-content"

import { doePlan } from "./doe-plan"
import { derived, KINDS } from "./doe-tables"
import { doePlanProblems, doePlanValues, runsJudgedBy } from "./doe-values"

const SAMPLE = sampleDoePlanSaved

type Table = "factors" | "measures" | "derived" | "hypotheses" | "runs"

const withRows = (
  table: Table,
  change: (rows: JsonObject[]) => JsonObject[],
  payload = SAMPLE
): JsonObject => ({ ...payload, [table]: change(tableOf(payload, table)) })

// One row with other answers, the rest as it is.
const withRow = (
  table: Table,
  id: string,
  cells: JsonObject,
  payload = SAMPLE
) =>
  withRows(
    table,
    (rows) => rows.map((row) => (row.id === id ? { ...row, ...cells } : row)),
    payload
  )

const withoutRow = (table: Table, id: string, payload = SAMPLE) =>
  withRows(table, (rows) => rows.filter((row) => row.id !== id), payload)

// Another level of a run, or none.
function withLevel(
  factor: string,
  run: string,
  value: number | undefined,
  payload = SAMPLE
): JsonObject {
  const grid = itemGridOf(payload.levels)

  return {
    ...payload,
    levels: {
      ...grid,
      cells: {
        ...grid.cells,
        [factor]: {
          ...grid.cells[factor],
          [run]: value === undefined ? {} : { value },
        },
      },
    },
  }
}

const levelsOfRun = (
  run: string,
  levels: readonly number[],
  payload = SAMPLE
) =>
  levels.reduce(
    (held, level, index) => withLevel(`FAC-0${index + 1}`, run, level, held),
    payload
  )

const runOf = (payload: JsonObject, id: string) =>
  tableOf(doePlanValues(payload), "runs").find((row) => row.id === id)

const typeOf = (payload: JsonObject, id = "RUN-01") => {
  const run = runOf(payload, id)

  return [run?.type, run?.stdOrder]
}

const run = (
  id: "CHK-01" | "CHK-02",
  payload: JsonObject | undefined,
  limits: Partial<LimitsNow> = {},
  testPlan?: TestPlanState
) =>
  gateOf("04F")
    .checks.find((check) => check.id === id)!
    .run({
      records: { [DOE_PLAN]: payload },
      limits: { ...startingLimits, ...limits },
      testPlan,
    })

const why = (payload: JsonObject | undefined, limits?: Partial<LimitsNow>) =>
  run("CHK-01", payload, limits).problem

const wrong = (payload: JsonObject) =>
  doePlanProblems(payload).map(({ field, row, column, message }) => [
    field,
    row,
    column,
    message,
  ])

describe("the type and the order of a run", () => {
  it("are those of the sheet", () => {
    expect(
      tableOf(doePlanValues(SAMPLE), "runs").map((row) => [
        row.id,
        row.type,
        row.stdOrder,
      ])
    ).toEqual([
      ["RUN-01", "Factorial (- + -)", "3"],
      ["RUN-02", "Factorial (- + +)", "7"],
      ["RUN-03", "Factorial (- - -)", "1"],
      ["RUN-04", "Factorial (- - +)", "5"],
      ["RUN-05", "Center Point (0 0 0)", "9"],
      ["RUN-06", "Factorial (+ - -)", "2"],
      ["RUN-07", "Factorial (+ + +)", "8"],
      ["RUN-08", "Factorial (+ + -)", "4"],
      ["RUN-09", "Factorial (+ - +)", "6"],
      ["RUN-10", "Center Point (0 0 0)", "10"],
    ])
  })

  it.each([
    [[130, 975, 70], "Other (- 0 +)", "-"],
    [[130, 975, 30], "Other (- 0 -)", "-"],
    [[130, 900, 30], "-", "-"],
    // What adding decimals up leaves behind is no other level.
    [[130.00000004, 1150, 30], "Factorial (- + -)", "3"],
  ])("of %j are %s and %s", (levels, type, order) => {
    expect(typeOf(levelsOfRun("RUN-01", levels))).toEqual([type, order])
  })

  it("are '-' while a level or a factor's own is missing", () => {
    expect(typeOf(withLevel("FAC-02", "RUN-01", undefined))).toEqual(["-", "-"])
    expect(typeOf(withRow("factors", "FAC-03", { high: null }))).toEqual([
      "-",
      "-",
    ])
    expect(typeOf({ ...SAMPLE, factors: [] })).toEqual(["-", "-"])
  })

  it("take 0 and numbers below it as levels", () => {
    const coded = withRow("factors", "FAC-01", { low: -1, center: 0, high: 1 })

    expect(typeOf(withLevel("FAC-01", "RUN-01", -1, coded))[0]).toBe(
      "Factorial (- + -)"
    )
    expect(typeOf(withLevel("FAC-01", "RUN-01", 0, coded))[0]).toBe(
      "Other (0 + -)"
    )
  })

  it("follow the factors, whatever their number", () => {
    const two = withoutRow("factors", "FAC-03")

    expect(typeOf(two, "RUN-05")).toEqual(["Center Point (0 0)", "5"])
    expect(typeOf(two, "RUN-07")).toEqual(["Factorial (+ +)", "4"])
  })
})

describe("the totals of the plan", () => {
  const totals = (payload: JsonObject) => {
    const { plannedRuns, totalReplicates, combinationsCovered, centerPoints } =
      doePlanValues(payload)

    return [plannedRuns, totalReplicates, combinationsCovered, centerPoints]
  }

  it("are those of the sheet", () => {
    expect(totals(SAMPLE)).toEqual(["10", "22", "8 of 8", "2"])
  })

  it("count only finished runs", () => {
    expect(totals(withLevel("FAC-01", "RUN-01", undefined))).toEqual([
      "9",
      "20",
      "7 of 8",
      "2",
    ])
    expect(totals(withRow("runs", "RUN-05", { replicates: 1.5 }))).toEqual([
      "9",
      "19",
      "8 of 8",
      "1",
    ])
  })

  it("count a combination once, and say '-' before there are levels", () => {
    expect(totals(levelsOfRun("RUN-02", [130, 1150, 30]))[2]).toBe("7 of 8")
    expect(totals({})).toEqual(["0", "0", "-", "0"])
  })
})

describe("the runs a hypothesis is judged on", () => {
  const judged = (cells: JsonObject, payload = SAMPLE) =>
    runsJudgedBy(cells, payload)

  it("are those of the sample", () => {
    const [one, two, three, four] = tableOf(SAMPLE, "hypotheses")

    expect(judged(one!)).toEqual(["RUN-06", "RUN-07", "RUN-08", "RUN-09"])
    expect(judged(two!)).toHaveLength(10)
    expect(judged(three!)).toEqual(judged(one!))
    expect(judged(four!)).toEqual(["RUN-05", "RUN-10"])
  })

  it("go by the planned level of the named factor", () => {
    expect(judged({ runs: "Low level", levelOf: "FAC-02" })).toEqual([
      "RUN-03",
      "RUN-04",
      "RUN-06",
      "RUN-09",
    ])
    expect(judged({ runs: "High level", levelOf: "FAC-09" })).toEqual([])
    expect(judged({ runs: "High level" })).toEqual([])
    expect(judged({})).toEqual([])
  })
})

describe("what is wrong", () => {
  it("is nothing in the sample", () => {
    expect(wrong(SAMPLE)).toEqual([])
  })

  const RISING = "Center must lie between Low and High."

  const MORE = "This must be more than the first number."

  const WHOLE = "Enter a whole number of 1 or more."

  it.each([
    ["center at low", withRow("factors", "FAC-01", { center: 130 }), RISING],
    ["center over high", withRow("factors", "FAC-01", { center: 160 }), RISING],
  ])("in a factor with its %s", (_, payload, message) => {
    expect(wrong(payload)[0]).toEqual(["factors", 0, "center", message])
  })

  it("in a level that is none of the factor's three, at its cell", () => {
    expect(wrong(withLevel("FAC-02", "RUN-01", 900))).toEqual([
      ["levels", 0, gridCellKey("FAC-02", "value"), "Use 800, 975 or 1150."],
    ])
    expect(wrong(withLevel("FAC-01", "RUN-04", 131))).toEqual([
      ["levels", 3, gridCellKey("FAC-01", "value"), "Use 130, 140 or 150."],
    ])
  })

  it("in a fixed control and a target whose numbers fall", () => {
    expect(
      wrong(withRow("measures", "VAR-01", { lowest: 43, highest: 42.5 }))
    ).toEqual([["measures", 0, "highest", MORE]])
    // One allowed value is a range too.
    expect(
      wrong(withRow("measures", "VAR-01", { lowest: 42, highest: 42 }))
    ).toEqual([])

    const between = (upTo: number) =>
      wrong(withRow("hypotheses", "EXP-01", { comparison: "Between", upTo }))

    expect(between(12)).toEqual([["hypotheses", 0, "upTo", MORE]])
    expect(between(12.1)).toEqual([])
  })

  it.each([0, 1.5, -2])("in %d replicates", (replicates) => {
    expect(wrong(withRow("runs", "RUN-02", { replicates }))).toEqual([
      ["runs", 1, "replicates", WHOLE],
    ])
  })

  it("in a worked-out response with one quantity twice, but not where it is unused", () => {
    expect(wrong(withRow("derived", "CAL-02", { fourth: "VAR-01" }))).toEqual([
      ["derived", 1, "fourth", "Pick two different quantities."],
    ])
    expect(
      wrong(
        withRow("derived", "CAL-02", { kind: KINDS.ratio, fourth: "VAR-01" })
      )
    ).toEqual([])
  })

  it("in a pick of a row that was removed, and in a name that is there twice", () => {
    const said = (payload: JsonObject) =>
      typedProblems(DOE_PLAN, payload, getTool(DOE_PLAN)!).map(
        ({ field, message }) => [field, message]
      )

    expect(said(withoutRow("measures", "VAR-04"))).toContainEqual([
      "derived",
      "VAR-04 is not one of the options",
    ])
    // A response that is one no more cannot be judged.
    expect(
      said(withRow("measures", "VAR-03", { role: "Other Reading" }))
    ).toContainEqual(["hypotheses", "VAR-03 is not one of the options"])
    expect(
      said(withRow("factors", "FAC-02", { name: "biomass thermal share" }))
    ).toContainEqual([
      "factors",
      "Factor FAC-02: the same Parameter Name as Factor FAC-03",
    ])
  })

  it("in a run with no level yet, by the run's own ID", () => {
    const gap = withLevel(
      "FAC-01",
      "RUN-04",
      undefined,
      withoutRow("runs", "RUN-02")
    )

    expect(
      typedProblems(DOE_PLAN, gap, getTool(DOE_PLAN)!).map(
        ({ message }) => message
      )
    ).toContain("FAC-01: fill in RUN-04.")
  })
})

describe("the cells of a worked-out response", () => {
  const labels = (kind: string) =>
    derived.field.columns
      .filter((column) => column.usedWhen && isUsed(column, { kind }))
      .map((column) => cellLabel(column, { kind }))

  it("are named after its kind, and only those it uses are there", () => {
    expect(labels("Ratio")).toEqual(["Divide", "By"])
    expect(labels("Water evaporated")).toEqual([
      "Wet feed rate (kg/hr)",
      "Moisture before (% WB)",
      "Moisture after (% WB)",
    ])
    expect(labels("Energy per kg of water")).toEqual([
      ...labels("Water evaporated"),
      "Heat input (MJ/hr)",
    ])
    expect(labels("")).toEqual([])
  })
})

describe("the IDs of a plan", () => {
  const save = (values: JsonObject) => withIdsGivenBy(doePlan, SAMPLE, values)

  it("give a new run its levels, and move no number when one is removed", () => {
    const grid = itemGridOf(SAMPLE.levels)

    const added = save({
      ...SAMPLE,
      runs: [...tableOf(SAMPLE, "runs"), { id: "new:1", replicates: 2 }],
      levels: {
        ...grid,
        cells: {
          ...grid.cells,
          "FAC-01": { ...grid.cells["FAC-01"], "#10": { value: 150 } },
        },
      },
    })

    expect(tableOf(added, "runs").at(-1)).toMatchObject({ id: "RUN-11" })
    expect(itemGridOf(added.levels).cells["FAC-01"]!["RUN-11"]).toEqual({
      value: 150,
    })

    const removed = save(withoutRow("runs", "RUN-03"))
    const kept = itemGridOf(removed.levels).cells["FAC-02"]!

    expect(kept["RUN-03"]).toBeUndefined()
    expect(kept["RUN-04"]).toEqual({ value: 800 })
    expect(Object.keys(kept)).toHaveLength(9)
    expect(removed.lastRun).toBe(10)
  })
})

describe("CHK-01, the plan is complete", () => {
  it("passes for the sample, and says what it found", () => {
    expect(run("CHK-01", SAMPLE)).toEqual({
      found: "4 hypotheses, 10 runs, 22 replicates",
    })
  })

  it("asks for as many runs as the limit, as the page does", () => {
    const seven = ["RUN-02", "RUN-04", "RUN-09"].reduce<JsonObject>(
      (held, id) => withoutRow("runs", id, held),
      SAMPLE
    )

    expect(why(seven)).toBe("Only 7 of 8 runs are complete.")
    expect(why(seven, { min_doe_runs: 7 })).toBeUndefined()
    expect(why(SAMPLE, { min_doe_runs: 11 })).toBe(
      "Only 10 of 11 runs are complete."
    )
    expect(limitedRowProblems(DOE_PLAN, seven, startingLimits)).toEqual([
      { field: "runs", message: "Add at least 8 rows." },
    ])

    const { fields } = withLimitedRows(getTool(DOE_PLAN)!, {
      ...startingLimits,
      min_doe_runs: 12,
    })

    expect(fields.find(({ key }) => key === "runs")).toMatchObject({
      leastRows: 12,
    })
  })

  it.each([
    [
      "factors",
      withRows("factors", (rows) => rows.slice(0, 2)),
      "Only 2 of 3 factors are complete.",
    ],
    [
      "responses and controls",
      withRows("measures", (rows) => rows.slice(0, 2)),
      "Only 2 of 3 responses and controls are complete.",
    ],
    [
      "hypotheses",
      withoutRow("hypotheses", "EXP-03"),
      "Only 3 of 4 hypotheses are complete.",
    ],
  ])("asks for the least number of %s", (_, payload, message) => {
    expect(why(payload)).toBe(message)
  })

  const extra = (payload: JsonObject) =>
    withIdsGivenBy(
      doePlan,
      SAMPLE,
      withRows(
        "hypotheses",
        (rows) => [...rows, { statement: "Later" }],
        payload
      )
    )

  it.each([
    ["EXP-05", extra(SAMPLE)],
    ["RUN-01", withLevel("FAC-01", "RUN-01", undefined)],
    ["RUN-01", withLevel("FAC-01", "RUN-01", 131)],
    ["CAL-02", withRow("derived", "CAL-02", { fourth: "" })],
    ["CAL-01", withRow("derived", "CAL-01", { second: "VAR-02" })],
    [
      "VAR-04",
      withRow("measures", "VAR-04", { role: "Fixed Control", lowest: 2 }),
    ],
  ])("names %s while it is not finished", (id, payload) => {
    expect(why(payload)).toContain(`Not complete yet: ${id}`)
  })

  it.each([
    ["ifRefuted", { ifRefuted: "" }],
    ["levelOf", { levelOf: "" }],
    ["upTo", { comparison: "Between" }],
    ["target", { target: null }],
    ["upstream", { upstream: "" }],
  ])("needs %s of a hypothesis", (_, cells) => {
    expect(why(withRow("hypotheses", "EXP-01", cells))).toBe(
      "Only 3 of 4 hypotheses are complete."
    )
  })

  it("asks for a response", () => {
    const none = withRows("measures", (rows) =>
      rows.map((row) => ({
        ...row,
        role: row.role === "Response (DV)" ? "Other Reading" : row.role!,
      }))
    )

    // The hypotheses judge what the app works out.
    const worked = withRows(
      "hypotheses",
      (rows) => rows.map((row) => ({ ...row, response: "CAL-02" })),
      none
    )

    expect(why(worked)).toBe("Add a response.")
  })

  it("asks for the replicates of the limit", () => {
    expect(why(withRow("runs", "RUN-03", { replicates: 1 }))).toBe(
      "Too few replicates: RUN-03."
    )
    expect(
      why(withRow("runs", "RUN-03", { replicates: 1 }), { min_replicates: 1 })
    ).toBeUndefined()
  })

  it("asks for two runs to judge each hypothesis on", () => {
    expect(why(withoutRow("runs", "RUN-10"))).toBe(
      "Judged on fewer than 2 runs: EXP-04."
    )
  })

  it("fails for a screen nobody started, and says what it needs", () => {
    expect(run("CHK-01", undefined)).toEqual({
      found: "0 hypotheses, 0 runs, 0 replicates",
      problem: "Only 0 of 3 factors are complete.",
    })
    expect(gateOf("04F").checks[0]!.needed(startingLimits)).toBe(
      "At least 3 factors, 3 responses and controls, 4 hypotheses and 8 runs with 2 replicates each"
    )
  })

  it("needs no worked-out response", () => {
    const none = withRow(
      "hypotheses",
      "EXP-03",
      { response: "VAR-02" },
      { ...SAMPLE, derived: [] }
    )

    expect(why(none)).toBeUndefined()
  })
})

describe("CHK-02, the supervisor approved the plan", () => {
  it.each([
    [
      undefined,
      "Not approved yet",
      "Ask your supervisor to approve the test plan.",
    ],
    [
      "not_asked",
      "Not approved yet",
      "Ask your supervisor to approve the test plan.",
    ],
    [
      "waiting",
      "Waits for the supervisor",
      "The test plan waits for the supervisor.",
    ],
    [
      "changes",
      "Changes asked",
      "The supervisor asked for changes to the test plan.",
    ],
    [
      "changed",
      "Changed after approval",
      "The test plan changed after it was approved. Ask for approval again.",
    ],
    ["approved", "Approved", undefined],
  ] as const)("says of %s: %s", (state, found, problem) => {
    expect(run("CHK-02", SAMPLE, {}, state)).toEqual({
      found,
      ...(problem && { problem }),
    })
  })
})

describe("the content that is approved", () => {
  const hash = planHashOf(SAMPLE)

  it("changes with every answer, and is the same with the old one back", () => {
    for (const changed of [
      withRow("hypotheses", "EXP-01", { target: 11 }),
      withRow("runs", "RUN-01", { replicates: 3 }),
      withRow("factors", "FAC-01", { basis: "By hand" }),
      withLevel("FAC-01", "RUN-01", 150),
      withoutRow("measures", "VAR-04"),
      // The order in which the tests are done.
      withRows("runs", (rows) => rows.toReversed()),
    ]) {
      expect(planHashOf(changed)).not.toBe(hash)
    }

    expect(planHashOf(withRow("hypotheses", "EXP-01", { target: 12 }))).toBe(
      hash
    )
  })

  it("leaves out what the app fills in", () => {
    expect(
      planHashOf({ ...SAMPLE, ...doePlanValues(SAMPLE), lastRun: 14 })
    ).toBe(hash)
    expect(planHashOf(undefined)).toBeUndefined()
  })
})

describe("the two limits of the plan", () => {
  it("are on the route Research, start on 8 and 2, and take whole numbers in their range", () => {
    const keys = limitsOfRoute("AC-RD").map(({ key }) => key)

    expect(keys).toEqual(
      expect.arrayContaining(["min_doe_runs", "min_replicates"])
    )
    expect(startingLimits).toMatchObject({ min_doe_runs: 8, min_replicates: 2 })

    const takes = (key: "min_doe_runs" | "min_replicates", value: string) =>
      limitFieldsOf(key).safeParse({ value, reason: "Why" }).success

    expect(
      ["4", "200", "3", "201", "8.5"].map((v) => takes("min_doe_runs", v))
    ).toEqual([true, true, false, false, false])
    expect(
      ["1", "20", "0", "21"].map((v) => takes("min_replicates", v))
    ).toEqual([true, true, false, false])
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("has the screen, with its checks and release row", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { gateOf: gateIn } = await import("@/lib/gates")
    const { registeredTools } = await import("@/lib/tools")
    const { workbookTools } = await import("@/server/workbook-tools")

    expect(registeredTools.map(({ id }) => id)).toContain(DOE_PLAN)
    expect(workbookTools["04F"]).toContain(DOE_PLAN)
    expect(gateIn("04F").checks.map(({ id }) => id)).toEqual(
      expect.arrayContaining(["CHK-01", "CHK-02"])
    )
    expect(gateIn("04F").releases[0]!.id).toBe("REL-01")
  })
})

it("has the sample's answers complete as they are first saved", () => {
  expect(z.array(z.json()).parse(sampleDoePlan.runs)).toHaveLength(10)
  expect(tableOf(SAMPLE, "factors").map(({ id }) => id)).toEqual([
    "FAC-01",
    "FAC-02",
    "FAC-03",
  ])
})
