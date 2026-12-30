import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { screenAiCheckOf } from "@/lib/ai-checks"
import { reconcileScreenAi } from "@/lib/ai-warnings"
import {
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  SITE_UTILITY_BALANCE,
  UTILITY_INFRA_CIVIL,
} from "@/lib/tool-id"
import "@/lib/tools"
import {
  adviceOn,
  answersOn,
  keptOf,
  lineRecords,
  materialOn,
  note,
  warningsOn,
  withCells,
} from "@/workbooks/testing-line-ai"

import {
  DUTY_NOT_IN_BALANCE,
  kinds03D,
  MAY_RUST,
  NO_CONNECTION_SIZE,
  NO_FINISH,
  TOO_LITTLE_POWER,
} from "./ai-check"

const sheet = lineRecords()

const P41 = EQUIPMENT_SCHEDULE

const P42 = EQUIPMENT_DATASHEETS

const twoSmall = withCells(sheet, P41, "equipment", "EQ-02", { unitPower: 5 })

describe("which screens of 03D have the helper", () => {
  it("is on the schedule and the datasheets only", () => {
    expect(screenAiCheckOf(P41)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(P42)?.rule.sentText).toBeDefined()
    expect(screenAiCheckOf(SITE_UTILITY_BALANCE)).toBeUndefined()
    expect(screenAiCheckOf(UTILITY_INFRA_CIVIL)).toBeUndefined()
  })
})

describe("Too little motor power", () => {
  it("says what the unit has and what the balance gives it, until the motor is big enough", () => {
    expect(warningsOn(P41, sheet)).toMatchObject([
      {
        kind: TOO_LITTLE_POWER,
        place: { type: "table", field: "equipment" },
        key: "UOP-01",
        sentence:
          "UOP-01 has 3 kW of machines. The energy balance gives it 4.5 kW.",
      },
    ])
    expect(
      warningsOn(
        P41,
        withCells(sheet, P41, "equipment", "EQ-01", { unitPower: 4.5 })
      )
    ).toEqual([])
  })

  it("finds nothing while the balance is not approved", () => {
    const { values, around } = answersOn(P41, sheet)

    expect(
      screenAiCheckOf(P41)!.rule.warnings!.find({
        values,
        around: { ...around, balance: undefined },
      })
    ).toEqual([])
  })

  it("reads the units from the saved screen, as the page never gets them", () => {
    const { values, around } = answersOn(P41, sheet)
    const typed = { ...values }

    delete typed.units

    expect(
      screenAiCheckOf(P41)!.rule.warnings!.find({ values: typed, around })
    ).toHaveLength(1)
  })

  it("keeps the other unit's warning once one of two is dismissed", () => {
    const { values, around } = answersOn(P41, twoSmall)
    const found = warningsOn(P41, twoSmall)

    expect(found.map(({ key }) => key)).toEqual(["UOP-01", "UOP-02"])

    // UOP-01 was dismissed, so only UOP-02 is stored as waiting.
    const [, second] = found

    expect(
      reconcileScreenAi({
        resolved: screenAiCheckOf(P41)!,
        tool: getTool(P41)!,
        values,
        around,
        stored: [
          {
            id: "one",
            entryKind: "warning",
            kind: second!.kind,
            warningKey: second!.key,
            place: second!.place,
            sentence: second!.sentence,
            advice: null,
            held: {},
          },
        ],
      })
    ).toMatchObject([
      {
        key: "UOP-02",
        advice: "Check the size of the motor, or the energy balance.",
      },
    ])
  })

  it("keeps advice with known numbers, and refuses safe and an invented number", () => {
    const adviceFor = (advice: string) =>
      adviceOn(P41, sheet, [{ key: "UOP-01", advice }]).kept["UOP-01"]

    expect(adviceFor("Give EQ-01 a motor of 4.5 kW.")).toBe(
      "Give EQ-01 a motor of 4.5 kW."
    )
    expect(adviceFor("Give EQ-01 a motor of 7 kW.")).toBeNull()
    expect(adviceFor("A bigger motor is safe here.")).toBeNull()
  })
})

describe("notes on the schedule", () => {
  const rust = (row: string, quote: string) =>
    keptOf(P41, sheet, note(MAY_RUST, "equipment", row, "material", quote))

  it("keeps May rust in food only where the material holds plain steel", () => {
    expect(rust("EQ-05", "Dewatering Press")).toMatchObject([
      { mode: "note", cells: {}, reason: kinds03D[MAY_RUST].fallback },
    ])
    expect(rust("EQ-10", "Process Blower")).toHaveLength(1)
    expect(rust("EQ-03", "Wet Cassava Grater")).toEqual([])
    expect(rust("EQ-08", "Hot-Air Furnace")).toEqual([])
  })

  const duty = (why: string) =>
    keptOf(
      P41,
      sheet,
      note(
        DUTY_NOT_IN_BALANCE,
        "equipment",
        "EQ-07",
        "duty",
        "345 kg/hr water evap",
        why
      )
    )

  it("keeps a duty that differs from the balance only with a known number", () => {
    const why = "The peak case evaporates 244.732 kg/hr."

    expect(duty(why)).toMatchObject([{ mode: "note", reason: why }])
    // 250 is nowhere.
    expect(duty("The peak case evaporates 250 kg/hr.")).toEqual([])
    expect(duty("")).toEqual([])
    expect(duty("The balance of UOP-05 gives another flow.")).toEqual([])
    expect(duty("244.732 kg/hr would be safe.")).toEqual([])
  })

  it("makes a note of a change, so no cell gets a value", () => {
    const [kept] = keptOf(P41, sheet, {
      ...note(MAY_RUST, "equipment", "EQ-05", "material", "Dewatering Press"),
      mode: "change",
      cells: [{ cell: "material", value: "AISI 304 SS" }],
    })

    expect(kept).toMatchObject({ mode: "note", cells: {} })
  })

  it("drops a note at another cell than that of its kind", () => {
    expect(
      keptOf(
        P41,
        sheet,
        note(MAY_RUST, "equipment", "EQ-05", "duty", "Dewatering Press"),
        note(NO_FINISH, "equipment", "EQ-05", "material", "Dewatering Press")
      )
    ).toEqual([])
  })
})

describe("notes on the datasheets", () => {
  it("keeps each kind on its own cell, with the app's sentence for an empty Why", () => {
    const interfaces = note(
      NO_CONNECTION_SIZE,
      "datasheets",
      "DSH-04",
      "interfaces",
      "210 bar Hyd Pack"
    )

    const finish = note(
      NO_FINISH,
      "datasheets",
      "DSH-06",
      "finish",
      "Dynamic Bal G6.3; Silencer"
    )

    expect(keptOf(P42, sheet, interfaces, finish)).toMatchObject([
      { reason: "Give the diameter of each connection.", cells: {} },
      {
        reason:
          "Say how the surfaces that touch food are finished and cleaned.",
      },
    ])
    expect(
      keptOf(
        P42,
        sheet,
        { ...interfaces, kind: NO_FINISH },
        {
          ...finish,
          kind: NO_CONNECTION_SIZE,
        }
      )
    ).toEqual([])
    expect(
      keptOf(P42, sheet, { ...interfaces, why: "This hose is harmless." })
    ).toMatchObject([{ reason: "Give the diameter of each connection." }])
  })
})

describe("what is sent from 03D", () => {
  it("sends the machines with their results and the approved balance", () => {
    const { text } = materialOn(P41, sheet).material

    expect(text).toContain("Automated Hydraulic Dewatering Press")
    expect(text).toContain("[Total Power (kW)] 7.5")
    expect(text).toContain("### UOP-01\n[Unit Operation]")
    expect(text).toContain("[Electrical in] 4.5 kW")
    expect(text).toContain("244.732 kg/hr of water to evaporate")
    expect(text).toContain("## Approved streams of P3")
  })

  it("sends the datasheets without the drawing, and four columns of the machines", () => {
    const { material } = materialOn(P42, sheet)

    expect(material.text).toContain("210 bar Hyd Pack")
    expect(material.text).not.toContain("arrangement")
    expect(
      Object.keys(material.sent.otherScreens[P41]!.tables.equipment![0]!.cells)
    ).toEqual(["id", "name", "duty", "material"])
  })
})
