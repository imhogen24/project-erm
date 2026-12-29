import type { JsonObject } from "@imhogen/engine/db/schema"
import { itemGridWorkedOf } from "@imhogen/engine/fields/item-grid"
import { gridSourcesFrom } from "@imhogen/engine/records/item-grids"
import { afterEach, describe, expect, it, vi } from "vitest"

import { withCopiedLists } from "@/lib/copied-lists"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues } from "@/lib/live-values"
import { rounded, startingLimits } from "@/lib/project-limits"
import {
  ANALYSIS_AND_NCR,
  DOE_PLAN,
  PRE_TEST,
  RAW_TEST_DATA,
} from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleDoePlanSaved } from "@/scripts/db/seed-experiments"

import { KINDS } from "./doe-tables"
import { averagesOf, loggedRuns, responseOf } from "./raw-data-values"
import { rawTestData } from "./raw-test-data"
import {
  DATA,
  PRE,
  withNumber,
  withoutRow,
  withRow,
  work,
} from "@/samples/test-data"

// With the factors, measures and runs of the plan, as the page reads the screen.
const asRead = {
  ...rawTestData,
  fields: await gridSourcesFrom(
    rawTestData.fields,
    async () => sampleDoePlanSaved
  ),
}

type Given = Parameters<typeof work>[0]

const chk05 = (data: JsonObject, given: Given = {}) => {
  const { found, problem } = gateOf("04F")
    .checks.find(({ id }) => id === "CHK-05")!
    .run(work({ data, ...given }))

  return [found, problem]
}

const shown = (data: JsonObject, given: Given = {}) =>
  liveValues(RAW_TEST_DATA, data, work({ data, ...given }))!

const said = (data: JsonObject, given: Given = {}) =>
  typedProblems(
    RAW_TEST_DATA,
    data,
    // Its list offers the instruments it holds a copy of.
    withCopiedLists(asRead, rawTestData, data),
    work({ data, ...given })
  ).map(({ field, row, column, message }) => [field, row, column, message])

const run = (id: string, cells: JsonObject, data = DATA) =>
  withRow(data, "log", id, cells)

const excluded = (ids: readonly string[], data = DATA) =>
  ids.reduce(
    (held, id) => run(id, { status: "Excluded", why: "Feeder stopped" }, held),
    data
  )

const moisture = (value: number, data = DATA) =>
  withNumber(data, "measured", "VAR-01", "RUN-01", value)

const valueOf = (data: JsonObject, id: string, item: string) =>
  rounded(
    loggedRuns(data, work({ data }))
      .find((each) => each.id === id)!
      .values.get(item) ?? NaN
  )

const average = (data: JsonObject, item: string) =>
  averagesOf(loggedRuns(data, work({ data }))).get(item)

describe("a worked-out response", () => {
  it("has the numbers of the sheet", () => {
    expect(
      ["RUN-01", "RUN-05", "RUN-08"].map((id) => [
        valueOf(DATA, id, "CAL-01"),
        valueOf(DATA, id, "CAL-02"),
      ])
    ).toEqual([
      [367.84507, 4.336065],
      // 333.1157775 exactly: the sheet's own export cuts the last decimal.
      [333.115778, 4.037635],
      [395.92299, 3.889645],
    ])
    expect(responseOf(KINDS.ratio, [1595, 367.84507])).toBeCloseTo(4.336065, 6)
  })

  it.each([
    [KINDS.ratio, [undefined, 2]],
    [KINDS.ratio, [2, 0]],
    [KINDS.water, [1148, 42.1, undefined]],
    // A moisture is from 0 to below 100.
    [KINDS.water, [1148, 100, 14.8]],
    [KINDS.water, [1148, 42.1, -1]],
    // Nothing dried.
    [KINDS.water, [1148, 14.8, 14.8]],
    [KINDS.water, [1148, 14, 14.8]],
    [KINDS.energy, [1148, 42.1, 14.8, undefined]],
    [KINDS.energy, [0, 42.1, 14.8, 1595]],
    [KINDS.energy, [1148, 14, 14.8, 1595]],
    ["", []],
  ])("cannot be worked out from %s of %j", (kind, inputs) => {
    expect(responseOf(kind, inputs)).toBeUndefined()
  })

  it("takes a dry flour of 0%", () => {
    expect(responseOf(KINDS.water, [100, 50, 0])).toBe(50)
  })

  it("follows the typing, and shows - without a number", () => {
    const cells = (data: JsonObject) => {
      const { cells: worked } = itemGridWorkedOf(shown(data).derivedWorked)

      return ["CAL-01", "CAL-02"].map((id) => worked[id]!["RUN-01"]!.value)
    }

    expect(cells(DATA)).toEqual(["367.845", "4.336"])
    expect(cells(withNumber(DATA, "measured", "VAR-02", "RUN-01", 12))).toEqual(
      ["392.668", "4.062"]
    )
    expect(cells(withNumber(DATA, "measured", "VAR-02", "RUN-01"))).toEqual([
      "-",
      "-",
    ])
  })
})

describe("the averages and the highest", () => {
  it("are those of the sheet", () => {
    expect(average(DATA, "FAC-01")?.average).toBe(140.12)
    expect(average(DATA, "VAR-02")?.average).toBe(12.19)
    expect(average(DATA, "CAL-01")?.average).toBe(330.330085)
    expect(average(DATA, "CAL-02")?.average).toBe(4.116517)
    expect(average(DATA, "VAR-03")?.highest).toBe(4.8)

    const { foot } = itemGridWorkedOf(shown(DATA).derivedWorked)

    expect(foot.average!.items["CAL-01"]).toEqual({ value: "330.33" })
    expect(foot.average!.items["CAL-02"]).toEqual({ value: "4.117" })
    expect(
      itemGridWorkedOf(shown(DATA).measuredWorked).foot.highest!.items["VAR-03"]
    ).toEqual({ value: "4.8" })
    expect(
      itemGridWorkedOf(shown(DATA).reachedWorked).foot.average!.items["FAC-01"]
    ).toEqual({ value: "140.12" })
  })

  it("leave out what is not Valid", () => {
    // RUN-09 has the highest gelatinization.
    expect(average(excluded(["RUN-09"]), "VAR-03")?.highest).toBe(4.7)
    expect(
      average(run("RUN-09", { status: "Flagged", why: "?" }), "VAR-03")?.highest
    ).toBe(4.7)
    expect(average({}, "VAR-03")).toBeUndefined()
    expect(
      itemGridWorkedOf(shown({}).measuredWorked).foot.average!.items["VAR-03"]
    ).toEqual({ value: "-" })
  })
})

describe("the log", () => {
  it("shows the plan beside each run, and counts them", () => {
    const values = shown(run("RUN-02", { status: "Flagged", why: "Odd" }))

    expect(tableOf(values, "log")[0]).toMatchObject({
      type: "Factorial (- + -)",
      planned: "2",
    })
    expect(values).toMatchObject({
      validRuns: "9 of 10",
      flaggedRuns: "1",
      excludedRuns: "0",
    })
    expect(shown(DATA).validRuns).toBe("10 of 10")
  })

  it("is locked with its reason while testing is on hold", () => {
    expect(shown(DATA)).toMatchObject({
      testing: "Cleared for testing",
      testingLock: "",
    })

    const pre = withRow(PRE, "checks", "PRE-03", { cleared: "No" })

    expect(shown(DATA, { pre })).toMatchObject({
      testing: "Hold test execution. Not cleared: PRE-03.",
      testingLock: "Testing is not cleared. Finish P6.1 and P6.2 first.",
    })
    expect(shown(DATA, { testPlan: "changed" }).testing).toBe(
      "Hold test execution. The test plan changed after it was approved. Ask for approval again."
    )
  })

  it("locks everything people type", () => {
    const typed = rawTestData.fields.flatMap((field) =>
      field.type === "table" && !field.hidden
        ? field.columns
            .filter(({ systemFilled }) => !systemFilled)
            .map(({ lockedWhile }) => lockedWhile)
        : field.type === "itemGrid" &&
            field.cells.some(({ type }) => type !== "worked")
          ? [field.lockedWhile]
          : []
    )

    expect(typed).toHaveLength(9)
    expect(new Set(typed)).toEqual(new Set(["testingLock"]))
    // And nothing else on the screen can be typed in.
    expect(
      rawTestData.fields.filter(
        (field) =>
          field.type !== "table" &&
          field.type !== "itemGrid" &&
          !("systemFilled" in field && field.systemFilled)
      )
    ).toEqual([])
  })
})

describe("what is wrong as it is typed", () => {
  it("is said of a valid run", () => {
    expect(said(DATA)).toEqual([])
    expect(said(moisture(43.1))).toEqual([
      [
        "log",
        0,
        "status",
        "Initial Wet Mash Moisture is 43.1. A valid run needs 41.5 to 42.5.",
      ],
    ])
    expect(said(moisture(41.4))).toHaveLength(1)
    expect([41.5, 42.5].map((value) => said(moisture(value)))).toEqual([[], []])

    expect(said(run("RUN-01", { replicates: 1 }))).toEqual([
      ["log", 0, "status", "A valid run needs at least 2 replicates."],
    ])

    // INS-03 was calibrated on 1 October 2026.
    expect(said(run("RUN-01", { date: "2026-09-30" }))[0]).toEqual([
      "log",
      0,
      "instruments",
      "INS-03, INS-05 were not calibrated on this day.",
    ])
    expect(
      said(run("RUN-01", { date: "2026-09-30", instruments: "INS-03" }))
    ).toEqual([
      ["log", 0, "instruments", "INS-03 was not calibrated on this day."],
    ])
  })

  it("is not said of an excluded run, nor of a flagged one", () => {
    const off = moisture(
      43.1,
      run("RUN-01", { date: "2026-09-30", replicates: 1 })
    )

    expect(said(off)).toHaveLength(2)
    expect(said(excluded(["RUN-01"], off))).toEqual([])
    expect(said(run("RUN-01", { status: "Flagged", why: "Odd" }, off))).toEqual(
      []
    )
  })

  it("asks for a whole number of replicates", () => {
    for (const replicates of [0, -1, 1.5]) {
      expect(said(run("RUN-01", { replicates }))).toEqual([
        ["log", 0, "replicates", "Enter a whole number of 1 or more."],
      ])
    }
  })

  it("follows the limit", () => {
    const limits = { ...startingLimits, min_replicates: 3 }

    expect(said(DATA, { limits })).toHaveLength(8)
    expect(said(DATA, { limits })[0]![3]).toBe(
      "A valid run needs at least 3 replicates."
    )
  })

  it("marks what a run still needs, and only a reason of an excluded one", () => {
    const followed = (cells: JsonObject) => ({
      ...DATA,
      log: tableOf(DATA, "log").map((row, index) =>
        index === 1 ? { id: row.id, ...cells } : row
      ),
    })

    expect(said(followed({ date: "2026-12-16" }))).toEqual([
      ["log", 1, "status", "Required"],
    ])
    expect(
      said(followed({ status: "Valid" })).map(([, , column]) => column)
    ).toEqual(["date", "time", "ambient", "instruments", "replicates"])
    expect(said(followed({ status: "Excluded" }))).toEqual([
      ["log", 1, "why", "Required"],
    ])
    expect(said(run("RUN-02", { status: "Flagged" }))).toEqual([
      ["log", 1, "why", "Required"],
    ])
    expect(said(withNumber(DATA, "reached", "FAC-02", "RUN-02"))).toEqual([
      ["reached", 1, "FAC-02 value", "Required"],
    ])
  })
})

describe("CHK-05", () => {
  it("passes with every run Valid or Excluded, and enough valid", () => {
    expect(chk05(DATA)).toEqual(["10 of 10 valid", undefined])
    expect(chk05(excluded(["RUN-05", "RUN-10"]))).toEqual([
      "8 of 10 valid",
      undefined,
    ])
  })

  it("needs nothing but the reason of an excluded run", () => {
    const bare = {
      ...DATA,
      log: tableOf(DATA, "log").map((row) =>
        row.id === "RUN-03"
          ? { id: "RUN-03", status: "Excluded", why: "Power cut" }
          : row
      ),
    }

    expect(chk05(withNumber(bare, "measured", "VAR-02", "RUN-03"))[1]).toBe(
      undefined
    )
    expect(chk05(excluded(["RUN-03"], run("RUN-03", {})))[1]).toBeUndefined()
    expect(chk05(run("RUN-03", { status: "Excluded" }))[1]).toBe(
      "Not complete yet: RUN-03."
    )
  })

  it.each([
    [run("RUN-03", { status: "" })],
    [run("RUN-03", { time: "" })],
    [run("RUN-03", { ambient: null })],
    [run("RUN-03", { instruments: "" })],
    [run("RUN-03", { instruments: "INS-99" })],
    [run("RUN-03", { replicates: 1 })],
    [run("RUN-03", { date: "2099-01-01" })],
    [run("RUN-03", { date: "2026-09-30" })],
    [withNumber(DATA, "reached", "FAC-01", "RUN-03")],
    [withNumber(DATA, "measured", "VAR-03", "RUN-03")],
    // Its water cannot be worked out.
    [withNumber(DATA, "measured", "VAR-02", "RUN-03", 50)],
    // It has no row yet.
    [withoutRow(DATA, "log", "RUN-03")],
    // Flagged asks for as much as Valid.
    [run("RUN-03", { status: "Flagged", why: "Odd", time: "" })],
    [run("RUN-03", { status: "Flagged" })],
  ])("names a run that is not complete, %#", (data) => {
    expect(chk05(data)[1]).toBe("Not complete yet: RUN-03.")
  })

  it("names a flagged run, and then too few valid ones", () => {
    const flagged = run("RUN-02", { status: "Flagged", why: "Odd reading" })

    expect(chk05(flagged)).toEqual([
      "9 of 10 valid",
      "Still flagged: RUN-02. Make it Valid or Excluded.",
    ])

    const three = excluded(["RUN-01", "RUN-02", "RUN-03"])

    expect(chk05(three)).toEqual([
      "7 of 10 valid",
      "Only 7 of 8 runs are valid.",
    ])
    expect(average(three, "FAC-01")?.average).toBe(144.385714)
    expect(
      chk05(three, { limits: { ...startingLimits, min_doe_runs: 7 } })[1]
    ).toBeUndefined()
  })

  it("counts every run as open before the screen is started", () => {
    expect(chk05({})).toEqual([
      "0 of 10 valid",
      "Not complete yet: RUN-01, RUN-02, RUN-03, RUN-04, RUN-05 and 5 more.",
    ])
  })
})

it("works for a plan with no worked-out responses", () => {
  const plan = { ...sampleDoePlanSaved, derived: [] }

  expect(chk05(DATA, { plan })[1]).toBeUndefined()
  expect(itemGridWorkedOf(shown(DATA, { plan }).derivedWorked).cells).toEqual(
    {}
  )
})

it("may stop no thesis-only pass: none of its checks may still fail", () => {
  for (const id of ["CHK-03", "CHK-04", "CHK-05"]) {
    expect(
      gateOf("04F").checks.find((each) => each.id === id)?.mayStillFail
    ).toBeUndefined()
  }

  expect(gateOf("04F").releases).toEqual(
    expect.arrayContaining([
      {
        id: "REL-02",
        deliverable: "ISO 17025 Calibration & Uncertainty Budget",
        owner: "TE",
      },
      {
        id: "REL-03",
        deliverable: "Verified Raw Experimental Dataset",
        owner: "TE",
      },
    ])
  )
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("has the four screens in their order, with the checks and the release rows", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { gateOf: gateIn } = await import("@/lib/gates")
    const { registeredTools } = await import("@/lib/tools")
    const ids = registeredTools.map(({ id }) => id)

    expect(ids.filter((id) => id.startsWith("04F"))).toEqual([
      DOE_PLAN,
      PRE_TEST,
      RAW_TEST_DATA,
      ANALYSIS_AND_NCR,
    ])
    expect(gateIn("04F").checks).toHaveLength(7)
    expect(gateIn("04F").releases).toHaveLength(4)

    // The approval of the plan and the bad result are there too.
    const { records } = work({
      data: withNumber(DATA, "measured", "VAR-02", "RUN-08", 12.3),
    })

    expect(
      gateIn("04F")
        .checks.find(({ id }) => id === "CHK-02")!
        .run(work({ testPlan: "changed" })).problem
    ).toBeDefined()
    expect(gateIn("04F").result!(records)).toMatchObject({
      result: "disproved",
      found: "Refuted: EXP-01",
    })
  })
})

describe("a response that cannot be worked out", () => {
  const wet = withNumber(DATA, "measured", "VAR-02", "RUN-03", 50)

  const SAYS = "Water Evaporated cannot be worked out from these numbers."

  it("says so at the status of its run, naming the first", () => {
    expect(said(wet)).toEqual([["log", 2, "status", SAYS]])
    expect(chk05(wet)[1]).toBe("Not complete yet: RUN-03.")
    expect(said(run("RUN-03", { status: "Flagged", why: "Odd" }, wet))).toEqual(
      [["log", 2, "status", SAYS]]
    )
  })

  it("says nothing of an excluded run, nor while a number is missing", () => {
    expect(said(excluded(["RUN-03"], wet))).toEqual([])
    expect(
      said(withNumber(wet, "measured", "VAR-04", "RUN-03")).filter(
        ([, , column]) => column === "status"
      )
    ).toEqual([])
    expect(said(DATA)).toEqual([])
  })
})
