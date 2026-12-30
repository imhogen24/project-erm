import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { isNoteActive } from "@/lib/ai-suggestions-shown"
import { EXPIRED } from "@/lib/calibration"
import { tableOf } from "@/lib/gate"
import { DATA_REPORT, FIELD_LOG, INSTRUMENT_LOG } from "@/lib/tool-id"
import {
  oddFieldReadings,
  shortCalibration,
} from "@/scripts/db/samples/rdp-495"
import { sampleReadings } from "@/scripts/db/seed-field-readings"
import { sampleInstruments } from "@/scripts/db/seed-investigation"
import {
  changesEverywhere,
  noteAt,
  rulesOn,
  savedAs,
  withCells,
} from "@/server/ai-check/testing-rules"
import { withStarts } from "@/server/limits/read-limits"

import {
  CALIBRATION_RAN_OUT,
  CALIBRATION_RUNS_OUT,
  FAR_FROM_OTHERS,
  OTHER_QUANTITY,
  OUTSIDE_RANGE,
} from "./ai-check"
import { instrumentsCalibrated } from "./gate"
import { instrumentStates } from "./instrument-table"
import { farFromOthers, oddReadings } from "./odd-readings"

const register = savedAs(INSTRUMENT_LOG, sampleInstruments)

const field = savedAs(FIELD_LOG, oddFieldReadings)

const onRegister = (values: JsonObject) =>
  rulesOn(INSTRUMENT_LOG, { [INSTRUMENT_LOG]: values })

const onField = (values: JsonObject) =>
  rulesOn(FIELD_LOG, { [FIELD_LOG]: values, [INSTRUMENT_LOG]: register })

const ins03 = (cells: JsonObject) =>
  withCells(register, "instruments", "INS-03", cells)

const reading = (id: string, cells: JsonObject) =>
  withCells(field, "readings", id, cells)

describe("which screens of 04B have the helper", () => {
  it("is on the instruments and the readings, not on the report", () => {
    expect(screenAiCheckOf(INSTRUMENT_LOG)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(FIELD_LOG)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(DATA_REPORT)).toBeUndefined()
  })
})

describe("P2.3, a calibration", () => {
  // The report date is 17 Dec 2026, and the interval 180 days.
  const said = (lastCal: string) =>
    onRegister(ins03({ lastCal })).warnings.map(({ kind, sentence }) => [
      kind,
      sentence,
    ])

  it.each([
    [
      "9 days",
      "2026-06-29",
      [
        CALIBRATION_RUNS_OUT,
        "INS-03 has 9 days left. Its calibration runs out on 26 Dec 2026.",
      ],
    ],
    [
      "13 days",
      "2026-07-03",
      [
        CALIBRATION_RUNS_OUT,
        "INS-03 has 13 days left. Its calibration runs out on 30 Dec 2026.",
      ],
    ],
    ["14 days", "2026-07-04", undefined],
    [
      "1 day",
      "2026-06-21",
      [
        CALIBRATION_RUNS_OUT,
        "INS-03 has 1 day left. Its calibration runs out on 18 Dec 2026.",
      ],
    ],
    [
      "0 days",
      "2026-06-20",
      [CALIBRATION_RUNS_OUT, "INS-03 has its last day on the report date."],
    ],
    [
      "a day too late",
      "2026-06-19",
      [
        CALIBRATION_RAN_OUT,
        "The calibration of INS-03 ran out on 16 Dec 2026.",
      ],
    ],
  ])("with %s left", (_, lastCal, expected) => {
    expect(said(lastCal)).toEqual(expected ? [expected] : [])
  })

  it("has the 9 days of the sample, and nothing without a report date", () => {
    const sample = savedAs(INSTRUMENT_LOG, shortCalibration)

    expect(onRegister(sample).warnings).toHaveLength(1)
    expect(onRegister({ ...sample, reportDate: null }).warnings).toEqual([])
  })

  it("says an instrument ran out exactly when CHK-03 does, and not of one calibrated again", () => {
    const again = {
      ...ins03({ lastCal: "2026-01-10", recalibratedAs: "INS-01" }),
    }

    for (const values of [
      register,
      ins03({ lastCal: "2026-06-20" }),
      ins03({ lastCal: "2026-06-19" }),
      again,
    ]) {
      const { problem = "" } = instrumentsCalibrated.run({
        records: { [INSTRUMENT_LOG]: values },
        limits: withStarts({}),
      })

      const expired = instrumentStates(values).some(
        ({ status }) => status === EXPIRED
      )

      expect(onRegister(values).said(CALIBRATION_RAN_OUT).length > 0).toBe(
        expired
      )
      expect(problem.includes("INS-03")).toBe(expired)
    }

    expect(onRegister(again).warnings).toEqual([])
  })

  it("sends the calibration as the screen shows it, and no certificate number", () => {
    const { text } = onRegister(savedAs(INSTRUMENT_LOG, shortCalibration))

    expect(text).toContain("Halogen Moisture Analyzer (±0.05%)")
    expect(text).toContain("[Next Cal Due] 26 Dec 2026")
    expect(text).toContain("[Days Left] 9")
    expect(text).toContain("[Calibration Status] VALID — DEPLOY")
    expect(text).not.toMatch(/CAL-MST|CAL-THM|certificate/i)
  })
})

describe("P2.4, far from the others", () => {
  it.each([
    ["one far off", [68.4, 68.9, 67.8, 68.1, 84], [4]],
    ["none far off", [68.4, 68.9, 67.8, 68.1, 69], []],
    ["four readings, one far off", [68.4, 68.9, 67.8, 84], []],
    ["a median distance of 0", [68, 68, 68, 68, 84], []],
    // Of six the median lies between two: 10.5, with distances of 1.5 at most.
    ["an even number", [9, 10, 11, 12, 10, 40], [5]],
  ])("with %s", (_, values, far) => {
    expect(farFromOthers(values).far).toEqual(far)
  })

  it("is far only above the limit, not at it", () => {
    // The distances are 0, 1, 1, 2 and the last, and their median is 1.
    const limit = 3.5 * 1.4826
    const at = (last: number) => farFromOthers([0, 1, -1, 2, last]).far

    // With the last one added the median is 1, and the distances 1, 0, 2, 1.
    expect(at(1 + limit)).toEqual([])
    expect(at(1 + limit + 0.001)).toEqual([4])
  })

  it("names the reading, the number of readings and their median", () => {
    expect(onField(field).warnings).toEqual([
      {
        kind: FAR_FROM_OTHERS,
        place: {
          type: "rowCell",
          field: "readings",
          rowId: "MEA-12",
          column: "value",
        },
        key: "MEA-12",
        sentence:
          "MEA-12 is 84 °C. The 5 readings of this kind lie around 68.4 °C.",
      },
    ])
    expect(onField(savedAs(FIELD_LOG, sampleReadings)).warnings).toEqual([])
  })

  it("goes when the reading is flagged or typed again, and changes no status", () => {
    const before = structuredClone(field)

    onField(field)
    expect(field).toEqual(before)
    expect(
      onField(reading("MEA-12", { status: "Flagged — Outlier" })).warnings
    ).toEqual([])
    expect(onField(reading("MEA-12", { value: 69 })).warnings).toEqual([])
  })

  it("groups by instrument, parameter and unit, whatever their capitals and spaces", () => {
    const { parameter } = tableOf(field, "readings")[2]!

    const written = String(parameter).toUpperCase().replaceAll(" ", "   ")

    expect(
      oddReadings(reading("MEA-10", { parameter: written, unit: "°c" }))
    ).toMatchObject([{ id: "MEA-12", count: 5 }])

    const others: JsonObject[] = [
      { instrument: "INS-02" },
      { parameter: "Inlet Air Temp" },
      { unit: "K" },
      { status: "Estimate Only" },
      { value: null },
    ]

    for (const cells of others) {
      expect(oddReadings(reading("MEA-10", cells))).toEqual([])
    }
  })
})

describe("P2.4, the notes of the AI", () => {
  const value = ["readings", "MEA-05", "value"] as const

  const outside = (why: string) =>
    noteAt(OUTSIDE_RANGE, value, { quote: "(0–30 m/s)", why })

  it("keeps a value outside the range, resting on its instrument and unit", () => {
    expect(
      onField(field).leftOf([outside("INS-02 goes up to 30 m/s.")])
    ).toMatchObject([
      {
        kind: OUTSIDE_RANGE,
        mode: "note",
        rowId: "MEA-05",
        cellKey: "value",
        cells: {},
        held: { value: "36.5", instrument: "INS-02", unit: "m/s" },
        reason: "INS-02 goes up to 30 m/s.",
      },
    ])
  })

  it("rests on the name of the instrument, which gives its range", () => {
    const [note] = onField(field).leftOf([outside("INS-02 goes up to 30 m/s.")])
    const row = tableOf(field, "readings").find(({ id }) => id === "MEA-05")

    const place = {
      type: "rowCell",
      field: "readings",
      rowId: "MEA-05",
      column: "value",
    } as const

    const isShown = (instruments: JsonObject) =>
      isNoteActive({ place, held: note!.held }, row, undefined, {
        [INSTRUMENT_LOG]: instruments,
      })

    const ins02 = (cells: JsonObject) =>
      withCells(register, "instruments", "INS-02", cells)

    expect(isShown(register)).toBe(true)
    expect(isShown(ins02({ name: "Anemometer (0–50 m/s)" }))).toBe(false)
    expect(isShown({ instruments: [] })).toBe(false)
  })

  it("rests on that name too when the instrument is made for something else", () => {
    const [note] = onField(field).leftOf([
      noteAt(OTHER_QUANTITY, ["readings", "MEA-06", "instrument"], {
        quote: "Cassava Cake Inlet Moisture (WB)",
        why: "It measures wind.",
      }),
    ])

    const { instrument } = note!.held

    const { name } = tableOf(register, "instruments").find(
      ({ id }) => id === instrument
    )!

    expect(Object.values(note!.held)).toContain(name)
  })

  it("leaves out a new value", () => {
    const left = onField(field).leftOf([
      {
        ...outside("INS-02 goes up to 30 m/s."),
        mode: "change",
        cells: [{ cell: "value", value: "16.5" }],
      },
    ])

    expect(left).toMatchObject([{ mode: "note", cells: {} }])
    expect(JSON.stringify(left)).not.toContain("16.5")
  })

  it.each([
    ["holds no number", "INS-02 cannot measure this."],
    ["has only the digits of an ID", "INS-02 does not reach this."],
    ["makes up a number", "INS-02 goes up to 45 m/s."],
    ["is empty", ""],
    ["says safe", "INS-02 is safe up to 30 m/s."],
    ["says safely", "INS-02 safely goes up to 30 m/s."],
    ["says harmless", "Harmless above 30 m/s."],
  ])("drops one whose Why %s", (_, why) => {
    expect(onField(field).leftOf([outside(why)])).toEqual([])
  })

  it("keeps an instrument made for something else, with the app's sentence", () => {
    const note = (cell: string) =>
      noteAt(OTHER_QUANTITY, ["readings", "MEA-06", cell], {
        quote: "Cassava Cake Inlet Moisture (WB)",
        why: "This is safe.",
      })

    expect(onField(field).leftOf([note("instrument")])).toMatchObject([
      { reason: "This instrument measures something else." },
    ])
    expect(onField(field).leftOf([note("parameter")])).toEqual([])
  })

  it("sends every column and the names of the instruments, and changes no cell", () => {
    const rules = onField(
      reading("MEA-01", {
        time: "09:30",
        status: "Flagged — Outlier",
        settled: "Cloud passed over",
      })
    )

    for (const sent of [
      "Solar Collector Outlet Air Temp",
      "09:30",
      "Cloud passed over",
      "Hot-Wire Digital Anemometer (0–30 m/s)",
    ]) {
      expect(rules.text).toContain(sent)
    }

    expect(rules.text).not.toMatch(/CAL-ANM|setupPhotos|2026-08-10/)

    const left = rules.leftOf(changesEverywhere(rules))

    for (const each of left) {
      expect(each).toMatchObject({ mode: "note", cells: {} })
    }
  })
})
