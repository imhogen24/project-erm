import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { afterEach, describe, expect, it, vi } from "vitest"

import { withFollowedRows } from "@/lib/followed-rows"
import { tableOf } from "@/lib/gate"
import { limitedRowProblems } from "@/lib/limited-rows"
import {
  approvedScreensRead,
  liveValues,
  problemsIn,
  screensRead,
} from "@/lib/live-values"
import { startingLimits, type LimitsNow } from "@/lib/project-limits"
import { CAPACITY_BASIS, TIME_STUDY } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleBasis, sampleStudy } from "@/scripts/db/sample-capacity"
import { withCell } from "@/server/phases/testing"
import { allTools } from "@/workbooks"

import { downtimeIncluded, gate, limitationsLogged, oeeWorkedOut } from "./gate"
import { timeStudy } from "./time-study"

const basis = withGivenIds(CAPACITY_BASIS, undefined, sampleBasis)

const study = withGivenIds(TIME_STUDY, undefined, sampleStudy)

type Saved = { basis?: JsonObject; study?: JsonObject; limits?: LimitsNow }

const workOf = (saved: Saved) => ({
  records: {
    [CAPACITY_BASIS]: saved.basis ?? basis,
    [TIME_STUDY]: saved.study ?? study,
  },
  limits: saved.limits ?? startingLimits,
})

const basisShown = (saved: Saved = {}) =>
  liveValues(CAPACITY_BASIS, saved.basis ?? basis, workOf(saved))!

const studyShown = (saved: Saved = {}) =>
  liveValues(TIME_STUDY, saved.study ?? study, workOf(saved))!

const station = (row: number, cell: JsonObject) =>
  withCell(basis, "stations", row, cell)

const trial = (row: number, cell: JsonObject) =>
  withCell(study, "trials", row, cell)

const run = (row: number, cell: JsonObject) => withCell(study, "oee", row, cell)

const limitation = (row: number, cell: JsonObject) =>
  withCell(study, "limitations", row, cell)

const rowsIn = tableOf

const without = (payload: JsonObject, table: string, ids: string[]) => ({
  ...payload,
  [table]: rowsIn(payload, table).filter(({ id }) => !ids.includes(String(id))),
})

describe("P2.1", () => {
  it("shows the sheet's numbers", () => {
    expect(basisShown()).toEqual({
      netTime: "450",
      shiftHours: "7.5",
      shiftOutput: "9,000",
      batches: "18",
      takt: "25",
      taktRate: "2.4",
      stations: [
        { run: "12", cycle: "16", check: "OK" },
        { run: "14", cycle: "21", check: "OK" },
        { run: "26", cycle: "35", check: "Over takt" },
        { run: "10", cycle: "14", check: "OK" },
        { run: "34", cycle: "48", check: "Over takt" },
      ],
      totalRun: "96",
      totalSetup: "17.5",
      totalDowntime: "20.5",
      totalWait: "59",
      longestCycle: "48 min, WS-05",
      downtimeIncluded: "5 of 5",
    })
  })

  it('shows "-" for what is not known yet, never 0', () => {
    const shown = basisShown({
      basis: {
        ...withCell(basis, "stations", 1, { setup: null }),
        batch: null,
      },
      study: {},
    })

    expect(shown).toMatchObject({
      batches: "-",
      takt: "-",
      taktRate: "-",
      totalRun: "-",
      totalSetup: "-",
      totalDowntime: "20.5",
      longestCycle: "-",
      downtimeIncluded: "4 of 5",
    })
    expect(rowsIn(shown, "stations")[0]).toEqual({
      run: "-",
      cycle: "-",
      check: "-",
    })
  })

  it.each<[string, JsonObject, string, string | undefined, string]>([
    [
      "shift",
      { shift: 0 },
      "shift",
      undefined,
      "Enter a number above 0, up to 1,440.",
    ],
    [
      "shift",
      { shift: 1441 },
      "shift",
      undefined,
      "Enter a number above 0, up to 1,440.",
    ],
    [
      "breaks",
      { breaks: -1 },
      "breaks",
      undefined,
      "Enter 0 or more, and less than the shift.",
    ],
    [
      "breaks",
      { breaks: 480 },
      "breaks",
      undefined,
      "Enter 0 or more, and less than the shift.",
    ],
    [
      "throughput",
      { throughput: 0 },
      "throughput",
      undefined,
      "Must be more than 0",
    ],
    ["batch", { batch: -5 }, "batch", undefined, "Must be more than 0"],
    [
      "setup",
      station(1, { setup: -1 }),
      "stations",
      "setup",
      "Enter 0 or more minutes.",
    ],
    [
      "downtime",
      station(1, { downtime: -1 }),
      "stations",
      "downtime",
      "Enter 0 or more minutes.",
    ],
    [
      "wait",
      station(1, { wait: -1 }),
      "stations",
      "wait",
      "Enter 0 or more minutes.",
    ],
    [
      "no downtime",
      station(1, { setup: 0, downtime: 0 }),
      "stations",
      "setup",
      "Enter the setup time or the downtime.",
    ],
    [
      "No",
      station(1, { isIncluded: "No" }),
      "stations",
      "isIncluded",
      "Include the downtime, then pick Yes.",
    ],
  ])("says what is wrong with %s: %j", (_, change, field, column, message) => {
    expect(problemsIn(CAPACITY_BASIS, { ...basis, ...change })).toEqual([
      { field, message, ...(column && { row: 1, column }) },
    ])
  })

  it("finds nothing wrong in the sample or in an empty screen", () => {
    expect(problemsIn(CAPACITY_BASIS, basis)).toEqual([])
    expect(problemsIn(CAPACITY_BASIS, {})).toEqual([])
    expect(problemsIn(CAPACITY_BASIS, { ...basis, shift: 1440 })).toEqual([])
    expect(
      problemsIn(CAPACITY_BASIS, station(1, { setup: 0, downtime: 1 }))
    ).toEqual([])
  })

  it("needs as many stations as the limit says", () => {
    const four = without(basis, "stations", ["WS-02"])

    expect(limitedRowProblems(CAPACITY_BASIS, four, startingLimits)).toEqual([
      { field: "stations", message: "Add at least 5 rows." },
    ])
    expect(
      limitedRowProblems(CAPACITY_BASIS, four, {
        ...startingLimits,
        min_workstations: 4,
      })
    ).toEqual([])
  })
})

describe("P2.2", () => {
  it("shows the sheet's numbers", () => {
    const shown = studyShown()

    expect(rowsIn(shown, "trials")[2]).toEqual({
      station: "Abrasive Peeling & Manual Trimming",
      mean: "26",
      spread: "15.4%",
      flag: "High variance",
    })
    expect(rowsIn(shown, "oee")[4]).toEqual({
      station: "Hydraulic Press Dewatering",
      planned: "450",
      availability: "72.2%",
      performance: "68.9%",
      quality: "87.5%",
      oee: "43.6%",
    })
    expect(shown).toMatchObject({
      fewestBatches: "8",
      outputNow: "533.33",
      capacity: "625",
      lowestOee: "27.4%, WS-04",
      averageOee: "36.3%",
      targetOee: "65%",
      againstTarget: "Below target",
      limitationsLogged: "3 of 3",
    })
  })

  it("compares the lowest OEE with the project's target", () => {
    const against = (target_oee: number) =>
      studyShown({ limits: { ...startingLimits, target_oee } }).againstTarget

    expect(against(25)).toBe("On target")
    expect(against(27.444444)).toBe("On target")
    expect(against(27.5)).toBe("Below target")
    expect(studyShown({ study: run(0, { loss: null }) }).againstTarget).toBe(
      "-"
    )
  })

  it.each<[JsonObject, string, string, string]>([
    [trial(1, { trial3: 0 }), "trials", "trial3", "Must be more than 0"],
    [run(1, { ideal: 0 }), "oee", "ideal", "Must be more than 0"],
    [
      run(1, { loss: -1 }),
      "oee",
      "loss",
      "Enter 0 or more, and less than the net time of 450 min.",
    ],
    [
      run(1, { loss: 450 }),
      "oee",
      "loss",
      "Enter 0 or more, and less than the net time of 450 min.",
    ],
    [
      run(1, { batchesRun: 0, goodBatches: null }),
      "oee",
      "batchesRun",
      "Enter a whole number above 0.",
    ],
    [
      run(1, { batchesRun: 8.5 }),
      "oee",
      "batchesRun",
      "Enter a whole number above 0.",
    ],
    [
      run(1, { batchesRun: 8, goodBatches: 9 }),
      "oee",
      "goodBatches",
      "Enter a whole number from 0 to 8.",
    ],
    [
      run(1, { batchesRun: 8, goodBatches: 1.5 }),
      "oee",
      "goodBatches",
      "Enter a whole number from 0 to 8.",
    ],
    [
      run(1, { batchesRun: null, goodBatches: -1 }),
      "oee",
      "goodBatches",
      "Enter a whole number of 0 or more.",
    ],
    [
      run(1, { ideal: 29 }),
      "oee",
      "ideal",
      "Performance is 103.3%, above 100%. Check the ideal cycle and the batches.",
    ],
    [
      run(1, { loss: 0, ideal: 450.1, batchesRun: 1, goodBatches: 1 }),
      "oee",
      "ideal",
      "Performance is 100.022222%, above 100%. Check the ideal cycle and the batches.",
    ],
  ])("says what is wrong: %#", (values, field, column, message) => {
    expect(problemsIn(TIME_STUDY, values, workOf({}))).toEqual([
      { field, row: 1, column, message },
    ])
  })

  it("names the performance of WS-05 with an ideal cycle of 42, and takes exactly 100%", () => {
    expect(
      problemsIn(TIME_STUDY, run(4, { ideal: 42 }), workOf({}))[0]?.message
    ).toBe(
      "Performance is 103.4%, above 100%. Check the ideal cycle and the batches."
    )
    expect(
      problemsIn(
        TIME_STUDY,
        run(4, { loss: 50, ideal: 50, batchesRun: 8 }),
        workOf({})
      )
    ).toEqual([])
  })

  it("leaves the net time out of the message while there is none", () => {
    expect(
      problemsIn(
        TIME_STUDY,
        run(0, { loss: -1 }),
        workOf({ basis: { ...basis, shift: null } })
      ).map(({ message }) => message)
    ).toEqual(["Enter 0 or more, and less than the net time."])
  })

  it("needs at least two limitations", () => {
    expect(
      typedProblems(
        TIME_STUDY,
        without(study, "limitations", ["LIM-02", "LIM-03"]),
        timeStudy,
        workOf({})
      )
    ).toContainEqual({
      field: "limitations",
      message: expect.stringContaining("Add at least 2 rows."),
    })
  })
})

describe("the rows of P2.2", () => {
  const followed = (stations: JsonObject, values = study) =>
    withFollowedRows(timeStudy, values, { [CAPACITY_BASIS]: stations })

  it("are the stations in their order, each with what was typed for its ID", () => {
    const [first, second, ...others] = rowsIn(basis, "stations")

    const changed = {
      ...basis,
      stations: [
        { ...second, name: "Washing" },
        first!,
        ...others,
        { id: "WS-06", name: "Drying" },
      ],
    }

    const rows = rowsIn(followed(changed), "trials")

    expect(rows.map(({ id, trial1 }) => [id, trial1])).toEqual([
      ["WS-02", 13.5],
      ["WS-01", 11.5],
      ["WS-03", 24],
      ["WS-04", 9.5],
      ["WS-05", 32],
      ["WS-06", undefined],
    ])
    expect(rowsIn(followed(changed), "oee")[5]).toEqual({ id: "WS-06" })
  })

  it("leave out a station that was removed, and nothing of the others", () => {
    const fewer = without(basis, "stations", ["WS-02"])

    expect(followed(fewer)).toEqual(
      without(without(study, "trials", ["WS-02"]), "oee", ["WS-02"])
    )
    // Also out of every sum, before P2.2 is saved again.
    expect(basisShown({ basis: fewer }).totalRun).toBe("82")
    expect(
      studyShown({ basis: without(basis, "stations", ["WS-04"]) }).lowestOee
    ).toBe("30.7%, WS-01")
    expect(followed({}, {})).toEqual({ trials: [], oee: [] })
  })

  it("come from a screen its sums read, on every screen that follows another", () => {
    const sources = allTools.flatMap(({ id, fields }) =>
      fields.flatMap((field) =>
        field.type === "table" && field.rowsFrom?.tool
          ? [[id, field.rowsFrom.tool] as const]
          : []
      )
    )

    expect(sources).toContainEqual([TIME_STUDY, CAPACITY_BASIS])

    for (const [id, tool] of sources) {
      expect([...screensRead(id), ...approvedScreensRead(id)]).toContain(tool)
    }
  })
})

const everyStation = (cell: JsonObject) => ({
  ...basis,
  stations: rowsIn(basis, "stations").map((row) => ({ ...row, ...cell })),
})

describe("CHK-01", () => {
  const check = (saved: Saved = {}) => downtimeIncluded.run(workOf(saved))

  it("passes with the sample", () => {
    expect(check()).toEqual({
      found: "Takt 25 min, 5 of 5 stations include downtime",
    })
    expect(downtimeIncluded.needed(startingLimits)).toContain("at least 5")
  })

  it.each<[string, Saved, string]>([
    [
      "no takt",
      { basis: { ...basis, throughput: null } },
      "The takt time is not worked out.",
    ],
    [
      "too few stations",
      { basis: without(basis, "stations", ["WS-02"]) },
      "Only 4 of 5 workstations are complete.",
    ],
    [
      "an unfinished station",
      { basis: station(1, { wait: null }) },
      "Only 4 of 5 workstations are complete.",
    ],
    [
      "a higher limit",
      { limits: { ...startingLimits, min_workstations: 6 } },
      "Only 5 of 6 workstations are complete.",
    ],
    [
      "no downtime",
      { basis: station(4, { setup: 0, downtime: 0 }) },
      "Downtime missing: WS-05.",
    ],
    [
      "downtime on No",
      { basis: station(3, { isIncluded: "No" }) },
      "Downtime missing: WS-04.",
    ],
    ["four trials", { study: trial(1, { trial5: null }) }, "Not timed: WS-02."],
  ])("fails with %s", (_, saved, problem) => {
    expect(check(saved).problem).toBe(problem)
  })

  it("says everything that is wrong, naming five stations at most", () => {
    const eight = {
      ...basis,
      batch: null,
      stations: Array.from({ length: 8 }, (_, index) => ({
        id: `WS-0${index + 1}`,
        name: "Press",
        setup: 1,
        downtime: 1,
        wait: index === 0 ? null : 1,
        isIncluded: "No",
      })),
    }

    expect(check({ basis: eight, study: {} })).toEqual({
      found: "Takt -, 0 of 8 stations include downtime",
      problem: [
        "The takt time is not worked out.",
        "Only 7 of 8 workstations are complete.",
        "Downtime missing: WS-01, WS-02, WS-03, WS-04, WS-05 and 3 more.",
        "Not timed: WS-01, WS-02, WS-03, WS-04, WS-05 and 3 more.",
      ].join(" "),
    })
  })
})

describe("CHK-02", () => {
  const check = (saved: Saved = {}) => oeeWorkedOut.run(workOf(saved))

  it("passes with the sample, and says that it is below the target", () => {
    expect(check()).toEqual({
      found: "Lowest OEE 27.4%, average 36.3%",
      note: "Lowest OEE is below the target of 65%.",
    })
    expect(
      check({ limits: { ...startingLimits, target_oee: 25 } }).note
    ).toBeUndefined()
  })

  it.each<[string, Saved, string]>([
    [
      "an empty answer",
      { study: run(3, { loss: null }) },
      "Not complete: WS-04.",
    ],
    [
      "four trials",
      { study: trial(3, { trial1: null }) },
      "Not complete: WS-04.",
    ],
    [
      "a new station",
      {
        basis: {
          ...basis,
          stations: [...rowsIn(basis, "stations"), { id: "WS-06" }],
        },
      },
      "Not complete: WS-06.",
    ],
    [
      "too long an ideal cycle",
      { study: run(4, { ideal: 42 }) },
      "Performance above 100%: WS-05.",
    ],
    [
      "no good batch",
      { study: run(0, { goodBatches: 0 }) },
      "OEE is 0: WS-01.",
    ],
    ["no stations", { basis: {} }, "There are no workstations yet."],
  ])("fails with %s", (_, saved, problem) => {
    expect(check(saved).problem).toBe(problem)
    expect(check(saved).note).toBeUndefined()
  })
})

describe("CHK-03", () => {
  const check = (saved: Saved = {}) => limitationsLogged.run(workOf(saved))

  it("passes with the sample", () => {
    expect(check()).toEqual({ found: "3 of 3 logged" })
  })

  it.each<[string, Saved, string]>([
    [
      "one row",
      { study: without(study, "limitations", ["LIM-02", "LIM-03"]) },
      "Only 1 of 2 limitations are complete.",
    ],
    [
      "a row on No",
      { study: limitation(1, { isLogged: "No" }) },
      "Not logged: LIM-02.",
    ],
    [
      "picks of removed stations",
      { basis: without(basis, "stations", ["WS-02", "WS-05"]) },
      "Only 1 of 2 limitations are complete.",
    ],
  ])("fails with %s", (_, saved, problem) => {
    expect(check(saved).problem).toBe(problem)
  })

  it("does not count a limitation of a removed station as logged", () => {
    expect(check({ basis: without(basis, "stations", ["WS-02"]) }).found).toBe(
      "2 of 3 logged"
    )
  })
})

it("hands over five documents, with AN, PL and DE signing, whatever the rest says", () => {
  expect(gate.releases.map(({ id, owner }) => [id, owner])).toEqual([
    ["REL-01", "AN"],
    ["REL-02", "AN"],
    ["REL-03", "AN"],
    ["REL-04", "AN"],
    ["REL-05", "PL"],
  ])
  expect(gate.signsFor.AN).toBe("Time study, OEE and bottleneck numbers")
  // A line over takt everywhere still passes: finding it is the point.
  expect(
    downtimeIncluded.run(workOf({ basis: everyStation({ downtime: 90 }) }))
      .problem
  ).toBeUndefined()
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it.each(["production", "development"] as const)(
    "%s has all four screens, five checks and the results of 03B",
    async (environment) => {
      vi.resetModules()
      vi.stubEnv("NODE_ENV", environment)

      const { allTools: tools } = await import("@/workbooks")
      const { workbookTools } = await import("@/server/workbook-tools")
      const { gateOf } = await import("@/lib/gates")
      const { allResults } = await import("@/workbooks/results")
      const expected = ["03B-P2.1", "03B-P2.2", "03B-P2.3", "03B-P2.4"]

      expect(workbookTools["03B"]).toEqual(expected)

      for (const id of expected) {
        expect(tools.some((tool) => tool.id === id)).toBe(true)
      }

      expect(gateOf("03B").checks.map(({ id }) => id)).toEqual([
        "CHK-01",
        "CHK-02",
        "CHK-03",
        "CHK-04",
        "CHK-05",
      ])
      expect(gateOf("03B").releases).toHaveLength(5)
      expect(allResults["03B"]).toBeDefined()
    }
  )
})
