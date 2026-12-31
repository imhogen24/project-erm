import { describe, expect, it } from "vitest"

import { screenAiCheckOf } from "@/lib/ai-checks"
import { startingLimits } from "@/lib/project-limits"
import {
  CONTROL_LIMITS,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  SAFETY_CLOSURE,
} from "@/lib/tool-id"
import "@/lib/tools"
import {
  adviceOn,
  keptOf,
  lineRecords,
  materialOn,
  note,
  warningsOn,
  withCells,
  type LineRecords,
} from "@/workbooks/testing-line-ai"

import {
  CONTROL_IS_NO_SAFEGUARD,
  DOES_NOT_STOP_CAUSE,
  HAZARD_NOT_CLOSED,
  kinds03E,
  NOT_TIGHT_ENOUGH,
  RISK_STILL_HIGH,
  TAG_DOES_NOT_MATCH,
  TAG_LETTERS_DO_NOT_FIT,
} from "./ai-check"
import { hazopClosed } from "./hazop-checks"
import { tagsMatch } from "./instrument-checks"

const line = lineRecords()

const P52 = INSTRUMENT_PID

const P53 = HAZOP_MATRIX

const hazard = (id: string, cells: Parameters<typeof withCells>[4]) =>
  withCells(line, P53, "hazards", id, cells)

const run = (check: typeof tagsMatch, records: LineRecords) =>
  check.run({ records, limits: startingLimits }).problem

describe("which screens of 03E have the helper", () => {
  it("is on the instruments and the hazards only", () => {
    expect(screenAiCheckOf(P52)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(P53)?.rule.sentText).toBeDefined()
    // Whole texts are sent, not only names.
    expect(screenAiCheckOf(P52)?.rule.sentText).toContain(
      "and the limits, interlocks, hazards and safety layers of P5"
    )
    expect(screenAiCheckOf(P53)?.rule.sentText).toContain(
      "and the limits, interlocks and instruments of P5"
    )
    expect(screenAiCheckOf(CONTROL_LIMITS)).toBeUndefined()
    expect(screenAiCheckOf(SAFETY_CLOSURE)).toBeUndefined()
  })
})

describe("Tag that does not match", () => {
  it("has one warning for each sentence of CHK-05, and none while all match", () => {
    expect(warningsOn(P52, line)).toEqual([])
    expect(run(tagsMatch, line)).toBeUndefined()

    // FT-101 becomes FT-109 in the index, and a hazard names a tag nobody has.
    const wrong = withCells(
      withCells(line, P52, "instruments", "INS-02", { tag: "FT-109" }),
      P53,
      "hazards",
      "HAZ-02",
      { safeguard: "LSH-999 trip" }
    )

    const found = warningsOn(P52, wrong)

    expect(found).toMatchObject([
      {
        kind: TAG_DOES_NOT_MATCH,
        key: "on-no-sheet",
        sentence: "On no P&ID: FT-109.",
      },
      { key: "not-in-index", sentence: "On a P&ID, not in the index: FT-101." },
      { key: "named" },
    ])
    expect(found[2]!.sentence).toContain("Named, but not in the index: ")
    expect(found[2]!.sentence).toContain("LSH-999 (HAZ-02)")
    expect(
      found.every(
        ({ place }) => place.type === "table" && place.field === "instruments"
      )
    ).toBe(true)
    expect(found.map(({ sentence }) => sentence).join(" ")).toBe(
      run(tagsMatch, wrong)
    )
  })
})

describe("warnings on the hazards", () => {
  it("warns from a risk of 10, and of one that is not closed below it", () => {
    const at = (resS: string, resL: string, status = "In Review") =>
      warningsOn(P53, hazard("HAZ-05", { resS, resL, status }))

    expect(at("5", "2")).toEqual([
      {
        kind: RISK_STILL_HIGH,
        place: {
          type: "rowCell",
          field: "hazards",
          rowId: "HAZ-05",
          column: "safeguard",
        },
        key: "HAZ-05",
        sentence: "HAZ-05 still has a risk of 10. It must be 9 or less.",
        noAiAdvice: true,
      },
    ])
    expect(at("3", "3")).toMatchObject([
      {
        kind: HAZARD_NOT_CLOSED,
        place: { rowId: "HAZ-05", column: "status" },
        sentence: "HAZ-05 is not closed.",
      },
    ])
    expect(at("3", "3", "Closed")).toEqual([])
  })

  it("leaves out a hazard that is not complete", () => {
    expect(
      warningsOn(
        P53,
        hazard("HAZ-05", {
          resS: "5",
          resL: "2",
          safeguard: "",
          status: "Open",
        })
      )
    ).toEqual([])
  })

  it("agrees with CHK-07", () => {
    const high = hazard("HAZ-06", {
      resS: "5",
      resL: "2",
      status: "In Review",
    })

    const open = hazard("HAZ-03", { status: "Open" })

    expect(run(hazopClosed, line)).toBeUndefined()
    expect(warningsOn(P53, line)).toEqual([])
    expect(run(hazopClosed, high)).toContain(
      "Still High or Critical: HAZ-06 (10)."
    )
    expect(warningsOn(P53, high)).toHaveLength(1)
    expect(run(hazopClosed, open)).toBe("Not closed: HAZ-03.")
    expect(warningsOn(P53, open)).toMatchObject([{ key: "HAZ-03" }])
  })

  it("never asks the AI about a risk that is too high, and drops what it says", () => {
    const both = withCells(
      hazard("HAZ-06", { resS: "5", resL: "2", status: "In Review" }),
      P53,
      "hazards",
      "HAZ-03",
      { status: "Open" }
    )

    const { asked, kept } = adviceOn(P53, both, [
      { key: "HAZ-06", advice: "Add an alarm." },
      { key: "HAZ-03", advice: "Find the magnet on the P&ID first." },
    ])

    expect(asked).not.toContain("HAZ-06")
    expect(kept).toEqual({
      "HAZ-06": null,
      "HAZ-03": "Find the magnet on the P&ID first.",
    })
    expect(kinds03E[RISK_STILL_HIGH].fallback).toBe(
      "Add a safeguard that works without the control system, such as a relief valve, a guard or a trip."
    )
  })
})

describe("notes on the instruments", () => {
  const washed = (row: string, quote: string, records = line) =>
    keptOf(
      P52,
      records,
      note(NOT_TIGHT_ENOUGH, "instruments", row, "ipRating", quote)
    )

  const drive = "Hammer-Mill Variable Frequency Drive"

  const rated = (ipRating: string) =>
    washed(
      "INS-05",
      drive,
      withCells(line, P52, "instruments", "INS-05", { ipRating })
    )

  it("keeps Not tight enough for washing below 5 only", () => {
    expect(washed("INS-05", drive)).toMatchObject([
      {
        mode: "note",
        held: { ipRating: "IP54" },
        reason: "Water is sprayed here. Use a rating that ends in 5 or more.",
      },
    ])
    // PT-101, IP67.
    expect(washed("INS-01", "IP67")).toEqual([])
    expect(rated("IP65")).toEqual([])
    expect(rated("IP69K")).toEqual([])
    expect(rated("")).toEqual([])
    expect(rated("to be chosen")).toEqual([])
    expect(rated("ip 54")).toHaveLength(1)
    expect(rated("IP5X")).toHaveLength(1)
    expect(rated("IP65 / IP54")).toHaveLength(1)
    expect(rated("IP65/54")).toHaveLength(1)
    expect(rated("IP67, 54")).toHaveLength(1)
    expect(rated("IP65/67")).toEqual([])
    expect(rated("IP65, 24 V")).toEqual([])
    expect(rated("IP54/65")).toHaveLength(1)
    expect(rated("IP65 / 54")).toHaveLength(1)
    // A voltage is no rating.
    expect(rated("IP65/24VDC")).toEqual([])
    expect(rated("IP66/IP69K")).toEqual([])
    // A number with a unit is no second rating; one before any other word is.
    expect(rated("IP65/24VDC")).toEqual([])
    expect(rated("IP65/24 VDC")).toEqual([])
    expect(rated("IP65 / 24 V DC")).toEqual([])
    expect(rated("IP65, 24.5 V")).toEqual([])
    expect(rated("IP65, 40 °C")).toEqual([])
    expect(rated("IP65/54 rated")).toHaveLength(1)
    expect(rated("IP66/69K")).toEqual([])
    // No rating starts above 6.
    expect(rated("IP65, 80 when open")).toEqual([])

    for (const other of [
      "10 barg",
      "10 bara",
      "20 mbar",
      "50 Nm",
      "50 N",
      "10 l/min",
      "20 m³/h",
      "40 deg C",
      "10 inch",
      "50 ohm",
      "50 Ω",
      "40 K",
      "40K",
      "30 s",
      "10 min",
      "24 months",
      "10 years",
      "20 to 28 VDC",
      "24-30 VDC",
      "50/60 Hz",
      "0.5 to 10 bar",
    ]) {
      expect(rated(`IP65, ${other}`), other).toEqual([])
      expect(rated(`IP54, ${other}`), other).toHaveLength(1)
    }

    expect(rated("IP65, 54 when closed")).toHaveLength(1)
  })

  it("keeps Tag letters do not fit on the tag only", () => {
    const letters = (cell: string) =>
      keptOf(
        P52,
        line,
        note(TAG_LETTERS_DO_NOT_FIT, "instruments", "INS-07", cell, "WT-501")
      )

    expect(letters("tag")).toHaveLength(1)
    expect(letters("signal")).toEqual([])
  })
})

describe("notes on the hazards", () => {
  const control = (safeguard: string, quote = safeguard) =>
    keptOf(
      P53,
      hazard("HAZ-01", { safeguard }),
      note(CONTROL_IS_NO_SAFEGUARD, "hazards", "HAZ-01", "safeguard", quote)
    )

  it("keeps Control is no safeguard for an alarm of the ordinary controls", () => {
    expect(control("PT-101 low alarm")).toMatchObject([
      {
        mode: "note",
        reason:
          "This fails together with the control. Name something that works without it.",
      },
    ])
    // INT-05 is on BPCS alone.
    expect(control("INT-05 holds the batch")).toHaveLength(1)
  })

  it("drops it where the safeguard names a safety system", () => {
    // CTL-05, which TT-701 measures, is on SIS, and so is INT-01.
    expect(control("TT-701 cutoff")).toEqual([])
    expect(control("Purge by INT-01")).toEqual([])
    expect(control("IT-201/401 trip")).toEqual([])
    expect(
      keptOf(
        P53,
        line,
        note(
          CONTROL_IS_NO_SAFEGUARD,
          "hazards",
          "HAZ-05",
          "safeguard",
          "SIS cutoff (XV-701)"
        )
      )
    ).toEqual([])
  })

  it("never says that something is safe, and takes no value for a cell", () => {
    const said = (why: string) =>
      keptOf(P53, line, {
        ...note(DOES_NOT_STOP_CAUSE, "hazards", "HAZ-02", "safeguard", "LOTO"),
        why,
      })

    for (const why of [
      "This is safe.",
      "It runs safely without this.",
      "The dust is harmless.",
    ]) {
      expect(said(why)).toMatchObject([
        { reason: "This does not act on the cause." },
      ])
    }

    expect(
      keptOf(
        P53,
        line,
        {
          ...note(DOES_NOT_STOP_CAUSE, "hazards", "HAZ-02", "resL", "LOTO"),
          mode: "change",
          cells: [{ cell: "resL", value: "2" }],
        },
        {
          ...note(DOES_NOT_STOP_CAUSE, "hazards", "HAZ-02", "status", "LOTO"),
          mode: "change",
          cells: [{ cell: "status", value: "Open" }],
        }
      )
    ).toEqual([])
    expect(
      keptOf(P53, line, {
        ...note(DOES_NOT_STOP_CAUSE, "hazards", "HAZ-02", "safeguard", "LOTO"),
        mode: "change",
        cells: [{ cell: "safeguard", value: "LOTO" }],
      })
    ).toMatchObject([{ mode: "note", cells: {} }])
  })
})

describe("what is sent from 03E", () => {
  it("sends the instruments with their results, and never an owner or a date", () => {
    const { text } = materialOn(P52, line).material

    expect(text).toContain("Hammer-Mill Variable Frequency Drive")
    expect(text).toContain("[P&ID Sheet] PID-01")
    expect(text).toContain("### AI\n")
    expect(text).toContain("table: layers")
    expect(text).not.toMatch(/owner|target date|2026-|2027-/i)
  })

  it("sends the hazards with their risks", () => {
    const { text } = materialOn(P53, line).material

    expect(text).toContain("### HAZ-05\n[Init Risk] 15\n[Init Tier] Critical")
    expect(text).toContain("Pressure")
    expect(text).not.toMatch(/owner|drawing/i)
  })
})
