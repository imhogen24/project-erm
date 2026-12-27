import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import { calibrationOn } from "@/lib/calibration"
import { gateOf } from "@/lib/gates"
import { limitedRowProblems, withLimitedRows } from "@/lib/limited-rows"
import { liveValues, problemsIn } from "@/lib/live-values"
import { parameterNumbers, shortNumber } from "@/lib/parameter-numbers"
import {
  limitFieldsOf,
  limitsOfRoute,
  startingLimits,
} from "@/lib/project-limits"
import {
  DATA_REPORT,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  SOURCE_LOG,
} from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import {
  sampleParameters,
  sampleReadings,
} from "@/scripts/db/seed-field-readings"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "@/scripts/db/seed-investigation"

import { measuredParameters } from "./parameter-table"

const rowsOf = z.array(z.record(z.string(), z.json()))

type Rows = z.output<typeof rowsOf>

type Phase = Record<string, JsonObject>

type Change = (phase: Phase) => Phase

const SAMPLE: Phase = Object.fromEntries(
  (
    [
      [INVESTIGATION_PLAN, samplePlan],
      [SOURCE_LOG, sampleSources],
      [INSTRUMENT_LOG, sampleInstruments],
      [FIELD_LOG, sampleReadings],
      [DATA_REPORT, sampleParameters],
    ] as const
  ).map(([toolId, values]) => [toolId, withGivenIds(toolId, undefined, values)])
)

const screenOf = {
  protocols: INVESTIGATION_PLAN,
  limitations: SOURCE_LOG,
  instruments: INSTRUMENT_LOG,
  readings: FIELD_LOG,
  parameters: DATA_REPORT,
} as const

type Table = keyof typeof screenOf

const rows =
  (table: Table, edit: (rows: Rows) => Rows): Change =>
  (phase) => {
    const toolId = screenOf[table]

    return {
      ...phase,
      [toolId]: {
        ...phase[toolId],
        [table]: edit(rowsOf.parse(phase[toolId]![table])),
      },
    }
  }

const cell = (table: Table, id: string, change: JsonObject) =>
  rows(table, (all) =>
    all.map((row) => (row.id === id ? { ...row, ...change } : row))
  )

const without = (table: Table, ...ids: string[]) =>
  rows(table, (all) => all.filter(({ id }) => !ids.includes(String(id))))

const reportDate =
  (day: string): Change =>
  (phase) => ({
    ...phase,
    [INSTRUMENT_LOG]: { ...phase[INSTRUMENT_LOG], reportDate: day },
  })

const after = (...changes: Change[]) =>
  changes.reduce((phase, change) => change(phase), SAMPLE)

const shown = (toolId: string, phase = SAMPLE, limits = startingLimits) =>
  liveValues(toolId, phase[toolId]!, { records: phase, limits })!

const parameter = (id: string, phase = SAMPLE) =>
  rowsOf
    .parse(shown(DATA_REPORT, phase).parameters)
    .find((row) => row.id === id)

const summary = (phase = SAMPLE, limits = startingLimits) =>
  rowsOf.parse(shown(DATA_REPORT, phase, limits).summary)

const problems = (toolId: string, phase: Phase) =>
  problemsIn(toolId, phase[toolId]!, { records: phase, limits: startingLimits })

const run = (id: string, phase = SAMPLE, limits = startingLimits) =>
  gateOf("04B")
    .checks.find((each) => each.id === id)!
    .run({ records: phase, limits })

const FLAGGED = { status: "Flagged — Outlier" }

const ESTIMATE = { status: "Estimate Only" }

const expired = cell("instruments", "INS-03", { interval: 60 })

describe("whether a calibration held on a day", () => {
  const certificate = { lastCal: "2026-10-01", interval: 72 }

  it.each([
    ["the day before Last Cal Date", "2026-09-30", "notYet"],
    ["Last Cal Date", "2026-10-01", "held"],
    ["Next Cal Due", "2026-12-12", "held"],
    ["the day after Next Cal Due", "2026-12-13", "ranOut"],
    ["no day", "", undefined],
  ])("on %s", (_case, day, held) => {
    expect(calibrationOn(certificate, day)).toBe(held)
  })

  it("is not known without a certificate that is complete", () => {
    expect(calibrationOn({ interval: 72 }, "2026-12-12")).toBeUndefined()
    expect(
      calibrationOn({ lastCal: "2026-10-01" }, "2026-12-12")
    ).toBeUndefined()
  })
})

describe("P2.4 Field Measurement Log", () => {
  it("counts the sample as eight verified readings", () => {
    expect(shown(FIELD_LOG)).toEqual({
      verifiedReadings: "8",
      openFlags: "0",
      estimates: "0",
    })
    expect(problems(FIELD_LOG, SAMPLE)).toEqual([])
  })

  it.each<[string, Change, { row: number; column: string; message: string }[]]>(
    [
      [
        "a calibration that ran out",
        expired,
        [5, 6].map((row) => ({
          row,
          column: "instrument",
          message: "The calibration of INS-03 ran out on 30 Nov 2026.",
        })),
      ],
      [
        "a reading before its calibration",
        cell("readings", "MEA-01", { date: "2026-10-31" }),
        [
          {
            row: 0,
            column: "instrument",
            message: "INS-05 was calibrated on 1 Nov 2026, after this reading.",
          },
        ],
      ],
      [
        "an instrument that is not complete",
        cell("instruments", "INS-03", { certificate: "" }),
        [5, 6].map((row) => ({
          row,
          column: "instrument",
          message: "Complete INS-03 on P2.3 first.",
        })),
      ],
      [
        "a reading after the report date",
        reportDate("2026-12-12"),
        [
          {
            row: 7,
            column: "date",
            message: "This is after the report date, 12 Dec 2026.",
          },
        ],
      ],
    ]
  )("refuses %s, and leaves it out of the count", (_case, change, found) => {
    const phase = after(change)

    expect(problems(FIELD_LOG, phase)).toEqual(
      found.map((each) => ({ field: "readings", ...each }))
    )
    expect(shown(FIELD_LOG, phase).verifiedReadings).toBe(
      String(8 - found.length)
    )
  })

  it("takes a reading on the last day of a calibration, whatever the report date says", () => {
    const phase = after(cell("instruments", "INS-03", { interval: 72 }))

    expect(problems(FIELD_LOG, phase)).toEqual([])
    expect(shown(FIELD_LOG, phase).verifiedReadings).toBe("8")
    // The register itself is judged on the day of the report.
    expect(run("CHK-03", phase).problem).toMatch(/INS-03/)
  })

  it.each([
    ["a flagged reading", FLAGGED],
    ["an estimate", ESTIMATE],
  ])("judges the calibration of %s too", (_case, status) => {
    expect(
      problems(FIELD_LOG, after(expired, cell("readings", "MEA-06", status)))
    ).toHaveLength(2)
  })

  it("never counts a flagged reading as verified, and its flag until it is settled", () => {
    const open = after(cell("readings", "MEA-02", FLAGGED))

    const blank = after(
      cell("readings", "MEA-02", { ...FLAGGED, settled: "  " })
    )

    const settled = after(
      cell("readings", "MEA-02", { ...FLAGGED, settled: "Lamp left on." })
    )

    for (const phase of [open, blank]) {
      expect(shown(FIELD_LOG, phase)).toMatchObject({
        verifiedReadings: "7",
        openFlags: "1",
      })
    }

    expect(shown(FIELD_LOG, settled)).toMatchObject({
      verifiedReadings: "7",
      openFlags: "0",
    })
  })

  it("counts an estimate apart, and a refused one nowhere", () => {
    const change = cell("readings", "MEA-06", ESTIMATE)

    expect(shown(FIELD_LOG, after(change))).toMatchObject({
      verifiedReadings: "7",
      estimates: "1",
    })
    expect(shown(FIELD_LOG, after(change, expired))).toMatchObject({
      verifiedReadings: "6",
      estimates: "0",
    })
  })

  it("asks for as many rows as the limit says", () => {
    const tool = getTool(FIELD_LOG)!
    const five = after(without("readings", "MEA-06", "MEA-07", "MEA-08"))

    expect(
      typedProblems(
        FIELD_LOG,
        five[FIELD_LOG]!,
        withLimitedRows(tool, startingLimits)
      )
    ).toContainEqual({ field: "readings", message: "Add at least 6 rows." })
    expect(
      limitedRowProblems(FIELD_LOG, five[FIELD_LOG]!, {
        ...startingLimits,
        min_field_readings: 5,
      })
    ).toEqual([])
  })

  it("says to complete an instrument whose name was emptied, in place of the list's own words", () => {
    const phase = after(cell("instruments", "INS-03", { name: "" }))
    // As the page has it: INS-03 is not offered without its name.
    const tool = getTool(FIELD_LOG)!

    const found = typedProblems(FIELD_LOG, phase[FIELD_LOG]!, tool, {
      records: phase,
      limits: startingLimits,
    }).filter(({ row }) => row === 5)

    expect(found.map(({ message }) => message)).toEqual([
      "Complete INS-03 on P2.3 first.",
    ])
  })

  it("says nothing about a row nobody has written in", () => {
    expect(
      typedProblems(
        FIELD_LOG,
        { readings: [{ id: "MEA-01" }] },
        getTool(FIELD_LOG)!,
        { records: SAMPLE, limits: startingLimits }
      )
    ).toEqual([])
  })
})

describe("P2.5 Data Verification & Rpt", () => {
  it.each([
    ["DAT-01", "W/m2", "2", "677.5", "236.88"],
    ["DAT-02", "°C", "2", "105.2", "52.04"],
    ["DAT-03", "m/s", "1", "16.5", "-"],
    ["DAT-04", "% WB", "2", "27.8", "23.19"],
    ["DAT-05", "MJ/kg", "1", "19.8", "-"],
  ])("sums up %s", (id, unit, samples, mean, spread) => {
    expect(parameter(id)).toMatchObject({
      unit,
      samples,
      mean,
      spread,
      gate: "Verified",
    })
  })

  it("counts the parameters, and each reading once", () => {
    expect(shown(DATA_REPORT)).toMatchObject({
      verifiedParameters: "5 of 5",
      totalSamples: "8",
    })
    expect(
      shown(
        DATA_REPORT,
        after(cell("parameters", "DAT-03", { readings: "MEA-05, MEA-05" }))
      ).totalSamples
    ).toBe("8")
    expect(
      shown(
        DATA_REPORT,
        after(cell("parameters", "DAT-01", { readings: "MEA-01" }))
      ).totalSamples
    ).toBe("7")

    const twice = after(
      rows("parameters", (all) => [...all, { ...all[2]!, id: "DAT-06" }])
    )

    expect(shown(DATA_REPORT, twice)).toMatchObject({
      verifiedParameters: "6 of 6",
      totalSamples: "8",
    })
  })

  it.each([
    [{ max: 16 }, "Out of Band"],
    [{ max: 16.5 }, "Verified"],
    [{ min: 16.5 }, "Verified"],
    [{ min: 16.6 }, "Out of Band"],
  ])("compares the mean of DAT-03 with %o", (targets, gate) => {
    expect(parameter("DAT-03", after(cell("parameters", "DAT-03", targets))))
      // Both targets are within.
      .toMatchObject({ gate })
  })

  it("compares the mean before it is shortened", () => {
    const phase = after(
      cell("readings", "MEA-05", { value: 16.504 }),
      cell("parameters", "DAT-03", { max: 16.5 })
    )

    expect(parameter("DAT-03", phase)).toMatchObject({
      mean: "16.5",
      gate: "Out of Band",
    })
  })

  it("leaves an estimate out, and takes its pick as a wrong answer", () => {
    const phase = after(cell("readings", "MEA-02", ESTIMATE))

    expect(parameter("DAT-01", phase)).toMatchObject({
      samples: "1",
      mean: "845",
      spread: "-",
      gate: "-",
    })
    expect(shown(DATA_REPORT, phase)).toMatchObject({
      verifiedParameters: "4 of 5",
      totalSamples: "7",
    })
    expect(run("CHK-05", phase).problem).toBe(
      "Only 4 of 5 parameters are complete."
    )

    const changed = after(
      cell("readings", "MEA-02", ESTIMATE),
      cell("parameters", "DAT-01", { readings: "MEA-01" })
    )

    expect(parameter("DAT-01", changed)).toMatchObject({ gate: "Verified" })
  })

  it("gives no verdict for mixed units, and names them", () => {
    const phase = after(
      cell("parameters", "DAT-01", { readings: "MEA-01, MEA-03" })
    )

    expect(parameter("DAT-01", phase)).toMatchObject({ unit: "-", gate: "-" })
    expect(problems(DATA_REPORT, phase)).toEqual([
      {
        field: "parameters",
        row: 0,
        column: "readings",
        message: "These readings have different units: W/m2, °C.",
      },
    ])
  })

  it("reads a unit without the spaces around it", () => {
    const phase = after(cell("readings", "MEA-02", { unit: " W/m2 " }))

    expect(problems(DATA_REPORT, phase)).toEqual([])
    expect(parameter("DAT-01", phase)).toMatchObject({
      unit: "W/m2",
      gate: "Verified",
    })
  })

  it("refuses a Max Target below Min Target, and takes the same number", () => {
    expect(
      problems(DATA_REPORT, after(cell("parameters", "DAT-03", { max: 11 })))
    ).toEqual([
      {
        field: "parameters",
        row: 2,
        column: "max",
        message: "Enter a number that is not below Min Target.",
      },
    ])
    expect(
      problems(DATA_REPORT, after(cell("parameters", "DAT-03", { max: 12 })))
    ).toEqual([])
  })

  it("has no verdict for a refused reading or an unfinished row", () => {
    expect(parameter("DAT-04", after(expired))).toMatchObject({
      unit: "-",
      samples: "0",
      mean: "-",
      spread: "-",
      gate: "-",
    })
    expect(
      parameter(
        "DAT-03",
        after(cell("parameters", "DAT-03", { parameter: "" }))
      )
    ).toMatchObject({ mean: "16.5", gate: "-" })
  })

  it("asks for at least five rows", () => {
    expect(
      typedProblems(
        DATA_REPORT,
        after(without("parameters", "DAT-05"))[DATA_REPORT]!,
        getTool(DATA_REPORT)!
      )
    ).toContainEqual({ field: "parameters", message: "Add at least 5 rows." })
  })
})

describe("the numbers of a parameter", () => {
  const of = (...values: number[]) =>
    parameterNumbers(values.map((value) => ({ value, unit: "m" })))

  it("has no mean without readings", () => {
    expect(of()).toEqual({
      samples: 0,
      unit: undefined,
      mean: undefined,
      spread: undefined,
    })
  })

  it("leaves out what adding decimals leaves behind", () => {
    expect(of(0.1, 0.2, 0.3).mean).toBe(0.2)
  })

  it("takes numbers below 0, and a spread of 0", () => {
    expect(of(-4, -4)).toMatchObject({ mean: -4, spread: 0 })
  })

  it.each([
    [undefined, "-"],
    [1.005, "1.01"],
    [16.5, "16.5"],
    [-0.001, "0"],
    [2e21, "2e+21"],
  ])("shows %s as %s", (value, text) => {
    expect(shortNumber(value)).toBe(text)
  })
})

describe("CHK-04 and CHK-05", () => {
  const says = (...changes: Change[]) => run("CHK-04", after(...changes))

  it("name readings whose calibration did not hold first", () => {
    expect(says(expired, cell("readings", "MEA-02", FLAGGED))).toEqual({
      found: "5 verified, 1 flag open, 0 estimates",
      problem: "Calibration did not hold: MEA-06, MEA-07.",
    })
    expect(
      says(cell("readings", "MEA-01", { date: "2026-10-31" })).problem
    ).toBe("Calibration did not hold: MEA-01.")
  })

  it("name an open flag before what is not complete", () => {
    expect(
      says(
        cell("readings", "MEA-02", FLAGGED),
        cell("readings", "MEA-08", { unit: "" })
      ).problem
    ).toBe("Flags to settle: MEA-02.")
    expect(
      says(
        cell("readings", "MEA-02", { ...FLAGGED, settled: "Measured again." })
      )
    ).toEqual({ found: "7 verified, 0 flags open, 0 estimates" })
  })

  it("say one estimate and one sample as one", () => {
    expect(says(cell("readings", "MEA-02", ESTIMATE)).found).toBe(
      "7 verified, 0 flags open, 1 estimate"
    )
    expect(
      run(
        "CHK-05",
        after(without("parameters", "DAT-01", "DAT-02", "DAT-04", "DAT-05"))
      ).found
    ).toBe("1 of 1 parameters, 1 sample")
  })

  it.each<[string, Change, string]>([
    ["with an empty cell", cell("readings", "MEA-08", { unit: "" }), "MEA-08"],
    ["after the report date", reportDate("2026-12-12"), "MEA-08"],
    [
      "with a removed instrument",
      without("instruments", "INS-03"),
      "MEA-06, MEA-07",
    ],
    [
      "with an instrument that is not complete",
      cell("instruments", "INS-04", { certificate: "" }),
      "MEA-08",
    ],
  ])("name a reading %s as not complete", (_case, change, ids) => {
    expect(says(change).problem).toBe(`Not complete yet: ${ids}.`)
  })

  it("follow the limit of readings", () => {
    const five = after(without("readings", "MEA-06", "MEA-07", "MEA-08"))

    expect(run("CHK-04", five).problem).toBe(
      "Only 5 of 6 readings are verified."
    )
    expect(
      run("CHK-04", five, { ...startingLimits, min_field_readings: 5 }).problem
    ).toBeUndefined()
  })

  it("name a parameter that is not verified, once enough are complete", () => {
    expect(
      run("CHK-05", after(cell("parameters", "DAT-03", { max: 16 })))
    ).toEqual({
      found: "4 of 5 parameters, 8 samples",
      problem: "Not verified: DAT-03. Check the readings and the targets.",
    })
    expect(run("CHK-05", after(expired)).problem).toBe(
      "Not verified: DAT-04. Check the readings and the targets."
    )
    expect(run("CHK-05", after(without("parameters", "DAT-05"))).problem).toBe(
      "Only 4 of 5 parameters are complete."
    )
  })

  it("fail with nothing filled in", () => {
    expect(run("CHK-04", {})).toEqual({
      found: "0 verified, 0 flags open, 0 estimates",
      problem: "Only 0 of 6 readings are verified.",
    })
    expect(run("CHK-05", {})).toEqual({
      found: "0 of 0 parameters, 0 samples",
      problem: "Only 0 of 5 parameters are complete.",
    })
  })
})

describe("the executive summary", () => {
  it("has the four lines of the sample, all passed", () => {
    expect(summary()).toEqual([
      {
        outcome: "Objectives: 5 of 5. Protocols cleared: 4 of 4",
        target: "At least 5 objectives and 4 protocols",
        status: "Passed",
      },
      {
        outcome: "Sources verified: 5 of 5. Limitations closed: 4 of 4",
        target: "At least 5 sources and 4 limitations",
        status: "Passed",
      },
      {
        outcome: "Valid: 5. Expired: 0",
        target: "At least 4 valid, 0 expired",
        status: "Passed",
      },
      {
        outcome: "Verified readings: 8. Parameters verified: 5 of 5",
        target: "At least 6 readings and 5 parameters",
        status: "Passed",
      },
    ])
  })

  it.each<[string, Change, number]>([
    ["CHK-01", cell("protocols", "PRT-02", { cleared: "No" }), 0],
    ["CHK-02", cell("limitations", "LIM-01", { status: "Open" }), 1],
    ["CHK-04", cell("readings", "MEA-05", { ambient: null }), 3],
    ["CHK-05", cell("parameters", "DAT-03", { max: 16 }), 3],
  ])("fails with %s in its own line", (check, change, line) => {
    const phase = after(change)

    expect(run(check, phase).problem).toBeDefined()
    expect(summary(phase)[line]).toMatchObject({ status: "Failed" })

    // Which lines pass is the same as on the phase page.
    expect(summary(phase).map(({ status }) => status)).toEqual(
      [["CHK-01"], ["CHK-02"], ["CHK-03"], ["CHK-04", "CHK-05"]].map((ids) =>
        ids.some((id) => run(id, phase).problem !== undefined)
          ? "Failed"
          : "Passed"
      )
    )
  })

  it("fails its third line with CHK-03, and follows the limits", () => {
    expect(summary(after(expired))[2]).toMatchObject({
      outcome: "Valid: 4. Expired: 1",
      status: "Failed",
    })
    expect(
      summary(SAMPLE, {
        ...startingLimits,
        min_calibrated_instruments: 5,
        min_field_readings: 9,
      }).map(({ target, status }) => [target, status])
    ).toEqual([
      ["At least 5 objectives and 4 protocols", "Passed"],
      ["At least 5 sources and 4 limitations", "Passed"],
      ["At least 5 valid, 0 expired", "Passed"],
      ["At least 9 readings and 5 parameters", "Failed"],
    ])
  })
})

describe("the figures for later phases", () => {
  it("are the verified parameters with their numbers", () => {
    const figures = measuredParameters(SAMPLE)

    expect(figures.map(({ id }) => id)).toEqual([
      "DAT-01",
      "DAT-02",
      "DAT-03",
      "DAT-04",
      "DAT-05",
    ])
    expect(figures[0]).toEqual({
      id: "DAT-01",
      name: "Solar Irradiance (GHI Range)",
      unit: "W/m2",
      samples: 2,
      mean: 677.5,
      spread: expect.closeTo(236.8808, 4),
      min: 450,
      max: 1000,
    })
    expect(figures[2]!.spread).toBeUndefined()
  })

  it("leave out an estimate, a flagged reading and a parameter that is Out of Band", () => {
    const idsAfter = (...changes: Change[]) =>
      measuredParameters(after(...changes)).map(({ id }) => id)

    expect(idsAfter(cell("readings", "MEA-08", ESTIMATE))).not.toContain(
      "DAT-05"
    )
    expect(
      idsAfter(
        cell("readings", "MEA-08", { ...FLAGGED, settled: "Bomb leaked." })
      )
    ).not.toContain("DAT-05")
    expect(idsAfter(cell("parameters", "DAT-03", { max: 16 }))).not.toContain(
      "DAT-03"
    )
    expect(measuredParameters({})).toEqual([])
  })
})

describe("the limit of readings", () => {
  it("is a whole number from 1 to 500 of research, 6 at the start", () => {
    expect(limitsOfRoute("AC-RD")).toContainEqual(
      expect.objectContaining({
        key: "min_field_readings",
        name: "Minimum field readings",
        rule: "at_least",
        startsOn: 6,
      })
    )

    const typed = (value: string) =>
      limitFieldsOf("min_field_readings").safeParse({ value, reason: "Agreed" })

    expect(typed("500").data?.value).toBe(500)

    for (const value of ["0", "501", "6.5"]) {
      expect(typed(value).error?.issues[0]?.message).toBe(
        "Enter a whole number from 1 to 500."
      )
    }
  })
})
