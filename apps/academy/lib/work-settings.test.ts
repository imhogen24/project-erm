import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { tableOf } from "@/lib/gate"
import { liveValues, problemsIn } from "@/lib/live-values"
import { PARAMS_AND_SAFETY } from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { withAdded, withoutRow, withRow } from "@/workbooks/03F/testing"
import { paramsAndSafety } from "@/workbooks/03G/params-and-safety"
import {
  existingLine,
  existingSettings,
  newLine,
  ofP5,
  scope,
  settings,
} from "@/workbooks/03G/testing"

import {
  limitsOfP5,
  rangeText,
  safetyChecksOf,
  setpointText,
  settingsOf,
} from "./work-settings"

const live = (payload: JsonObject, work = newLine()) =>
  liveValues(PARAMS_AND_SAFETY, payload, work)!

const texts = (payload: JsonObject, work = newLine()) =>
  tableOf(live(payload, work), "parameters").map(({ setpoint, range }) => [
    setpoint,
    range,
  ])

const problems = (payload: JsonObject, work = newLine()) =>
  problemsIn(PARAMS_AND_SAFETY, payload, work)

const parameter = (place: number, cells: JsonObject) =>
  withRow(settings, "parameters", place, cells)

const isComplete = (payload: JsonObject, place: number) =>
  settingsOf(newLine().records, payload)[place]!.isComplete

const PEELER = 8

describe("Target Setpoint and Allowed Range", () => {
  it("are read from P5 up to its alarms, never its trips", () => {
    expect(texts(settings)).toEqual([
      ["2.5 bar", "1.8 to 3.2 bar"],
      ["11.5 A", "At most 13.5 A"],
      ["48 °C", "At most 65 °C"],
      ["180 bar", "At most 200 bar"],
      ["140 °C", "130 to 150 °C"],
      ["65 °C", "58 to 72 °C"],
      ["1.2 kPa", "At most 1.8 kPa"],
      ["0.9 kPa", "At most 1.6 kPa"],
      ["90 s", "85 to 95 s"],
      ["43.5 % WB", "42 to 45 % WB"],
      ["11.5 % WB", "At most 12 % WB"],
    ])
  })

  it("are those of the sheet on a line with no P5", () => {
    expect(texts(existingSettings, existingLine())).toEqual([
      ["2.5 bar", "2.2 to 2.8 bar"],
      ["90 s", "85 to 95 s"],
      ["200 bar", "190 to 210 bar"],
      ["43.5 % WB", "42 to 45 % WB"],
      ["140 °C", "137 to 143 °C"],
      ["72 °C", "68 to 76 °C"],
      ["1.1 kPa", "0.8 to 1.5 kPa"],
      ["11.5 % WB", "At most 12 % WB"],
    ])
  })

  it("say At least, and '-' for a missing part", () => {
    expect(rangeText({ low: 4, unit: "bar" })).toBe("At least 4 bar")
    expect(rangeText({ target: 5, unit: "bar" })).toBe("-")
    expect(rangeText({ low: 4, unit: "" })).toBe("-")
    expect(setpointText({ target: 5, unit: "bar" })).toBe("5 bar")
    expect(setpointText({ unit: "bar" })).toBe("-")
    expect(setpointText({ target: 5, unit: "" })).toBe("-")
  })

  it("follow the copy that comes with the saved screen, as the page has none", () => {
    const typed = Object.fromEntries(
      Object.entries(settings).filter(([key]) => !(key in ofP5))
    )

    expect(texts(typed)).toEqual(texts(settings))
    expect(problems(typed)).toEqual([])
    expect(live(typed).limitsUsed).toBe("8 of 8")
  })
})

describe("the totals", () => {
  it("count the sample", () => {
    expect(live(settings)).toMatchObject({
      parametersComplete: "11 of 11",
      limitsUsed: "8 of 8",
      safetyVerified: "6 of 6",
      openGaps: "0",
    })
    expect(live(existingSettings, existingLine())).toMatchObject({
      parametersComplete: "8 of 8",
      limitsUsed: "-",
      safetyVerified: "6 of 6",
      openGaps: "0",
    })
  })

  it("count a limit of P5 only for a complete parameter", () => {
    expect(
      limitsOfP5(newLine().records, parameter(2, { frequency: "" }))?.unused
    ).toEqual(["CTL-03"])
    expect(live(parameter(2, { variable: "CTL-04" })).limitsUsed).toBe("7 of 8")
  })

  it("count every safety row as a gap that is not complete and verified", () => {
    expect(
      live(withRow(settings, "safety", 1, { verified: "No" }))
    ).toMatchObject({ safetyVerified: "5 of 6", openGaps: "1" })
    expect(
      live(withRow(settings, "safety", 1, { verified: "" })).openGaps
    ).toBe("1")
    expect(live(withRow(settings, "safety", 1, { ppe: "" })).openGaps).toBe("1")
  })
})

describe("wrong answers in a parameter", () => {
  const messageAt = (cells: JsonObject, place = PEELER) =>
    problems(parameter(place, cells)).map(({ row, column, message }) => [
      row,
      column,
      message,
    ])

  it("are none in the sample, on either line", () => {
    expect(problems(settings)).toEqual([])
    expect(problems(existingSettings, existingLine())).toEqual([])
  })

  it.each<[string, JsonObject, string, string]>([
    [
      "neither limit",
      { lowest: null, highest: null },
      "highest",
      "Add the lowest or the highest allowed.",
    ],
    [
      "a lowest above the target",
      { lowest: 95, highest: null },
      "lowest",
      "The target must lie within the allowed range.",
    ],
    [
      "a highest below the target",
      { highest: 89 },
      "highest",
      "The target must lie within the allowed range.",
    ],
    [
      "equal limits",
      { lowest: 90, highest: 90 },
      "highest",
      "The highest must be above the lowest.",
    ],
    [
      "limits the wrong way round, before a target",
      { target: null, lowest: 95, highest: 85 },
      "highest",
      "The highest must be above the lowest.",
    ],
  ])("say so for %s", (_, cells, column, message) => {
    expect(messageAt(cells)).toEqual([[PEELER, column, message]])
    expect(isComplete(parameter(PEELER, cells), PEELER)).toBe(false)
  })

  it.each<JsonObject>([
    { target: 85 },
    { target: 95 },
    { lowest: null },
    { highest: null },
    { target: 0.3, lowest: 0.1 + 0.2, highest: 1 },
  ])("take %o", (cells) => {
    expect(messageAt(cells)).toEqual([])
    expect(isComplete(parameter(PEELER, cells), PEELER)).toBe(true)
  })

  it("ask for a limit of P5", () => {
    expect(messageAt({ variable: "" }, 4)).toEqual([
      [4, "variable", "Pick a limit of P5."],
    ])
    expect(isComplete(parameter(4, { variable: "" }), 4)).toBe(false)
  })

  it("refuse P5 on a project without one", () => {
    const changed = withRow(existingSettings, "parameters", 0, { from: "P5" })

    expect(problems(changed, existingLine())).toEqual([
      {
        field: "parameters",
        row: 0,
        column: "from",
        message: "This project has no P5. Choose Own limits.",
      },
    ])
  })

  it.each(["name", "unit", "target", "gauge", "frequency", "sop"])(
    "are no message for an empty %s, but the row is not complete",
    (column) => {
      expect(messageAt({ [column]: null })).toEqual([])
      expect(isComplete(parameter(PEELER, { [column]: null }), PEELER)).toBe(
        false
      )
    }
  )

  it("leave a row on P5 incomplete without an instrument, or with a removed one", () => {
    expect(isComplete(settings, 4)).toBe(true)
    expect(isComplete(parameter(4, { instruments: "" }), 4)).toBe(false)
    expect(isComplete(parameter(4, { instruments: "TT-999" }), 4)).toBe(false)
    expect(isComplete(parameter(4, { instruments: "TT-701, TT-999" }), 4)).toBe(
      false
    )
  })

  it("leave a row incomplete whose limit or SOP is gone", () => {
    const gone = withoutRow(settings, "variables", 4)

    expect(isComplete(gone, 4)).toBe(false)
    expect(texts(gone)[4]).toEqual(["-", "-"])

    const without = newLine({ scope: withoutRow(scope, "sops", 1) })

    expect(
      settingsOf(without.records)
        .filter((each) => !each.isComplete)
        .map(({ id }) => id)
    ).toEqual(["PRM-02", "PRM-09"])
  })
})

describe("wrong answers in a safety check", () => {
  const without = withRow(settings, "safety", 0, { hazards: "" })

  it("ask for a hazard on a new line only", () => {
    expect(problems(without)).toEqual([
      {
        field: "safety",
        row: 0,
        column: "hazards",
        message: "Pick the hazard of P5 it guards against.",
      },
    ])
    expect(safetyChecksOf(newLine().records, without)[0]).toMatchObject({
      isComplete: false,
      isVerified: false,
    })
    expect(
      safetyChecksOf(existingLine().records).every(
        ({ isVerified }) => isVerified
      )
    ).toBe(true)
  })

  it("leave a row incomplete whose hazard is gone", () => {
    expect(
      safetyChecksOf(newLine().records, withoutRow(settings, "hazards", 0))[0]
        ?.isComplete
    ).toBe(false)
  })
})

describe("the page", () => {
  it("says nothing of a row nobody has written in", () => {
    const blank = {
      ...ofP5,
      parameters: [{ from: "Own limits" }],
      safety: [{ verified: "No" }],
    }

    const found = typedProblems(
      PARAMS_AND_SAFETY,
      blank,
      { fields: paramsAndSafety.fields },
      newLine({ settings: blank })
    )

    expect(found.filter(({ row }) => row !== undefined)).toEqual([])
    expect(problems(blank)).toHaveLength(2)
  })

  it("keeps the answers of an added row apart", () => {
    const more = withAdded(settings, "parameters", {
      id: "PRM-12",
      from: "P5",
    })

    expect(problems(more).map(({ row }) => row)).toEqual([11])
  })
})
