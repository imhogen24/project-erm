import { describe, expect, it } from "vitest"

import { machinesOf } from "@/lib/equipment"
import "@/lib/tools"
import { EQUIPMENT_SCHEDULE } from "@/lib/tool-id"
import { answersOn, lineRecords, withCells } from "@/workbooks/testing-line-ai"

import { underpoweredUnits } from "./motor-power"

const sheet = lineRecords()

const found = (records = sheet) =>
  underpoweredUnits(
    machinesOf(records[EQUIPMENT_SCHEDULE]),
    answersOn(EQUIPMENT_SCHEDULE, records).around.balance!.units
  )

const machine = (id: string, cells: Parameters<typeof withCells>[4]) =>
  withCells(sheet, EQUIPMENT_SCHEDULE, "equipment", id, cells)

describe("motor power against the energy balance", () => {
  it("finds only UOP-01 of the sheet's five units", () => {
    expect(
      answersOn(EQUIPMENT_SCHEDULE, sheet).around.balance!.units.map(
        ({ unitId, electricalIn }) => [unitId, electricalIn]
      )
    ).toEqual([
      ["UOP-01", 4.5],
      ["UOP-02", 5.5],
      ["UOP-03", 15],
      ["UOP-04", 4],
      ["UOP-05", 7.5],
    ])
    expect(found()).toEqual([
      { unitId: "UOP-01", power: 3, needed: 4.5, machines: ["EQ-01"] },
    ])
  })

  it("takes equal power as enough, and anything less as too little", () => {
    expect(found(machine("EQ-01", { unitPower: 4.5 }))).toEqual([])
    expect(found(machine("EQ-01", { unitPower: 4.49 }))).toHaveLength(1)
    expect(found(machine("EQ-01", { unitPower: 1.5, quantity: 3 }))).toEqual([])
  })

  it("counts a machine that serves two units in full for each", () => {
    // UOP-03 has 15 kW without the pump, and UOP-04 has 2.2 + 0.8 + 1 = 4 kW with it.
    const small = withCells(
      machine("EQ-05", { unitPower: 0.8 }),
      EQUIPMENT_SCHEDULE,
      "equipment",
      "EQ-06",
      { unitPower: 1 }
    )

    expect(found(small).map(({ unitId }) => unitId)).toEqual(["UOP-01"])
    expect(
      found(
        withCells(small, EQUIPMENT_SCHEDULE, "equipment", "EQ-04", {
          unitPower: 2.1,
        })
      )
    ).toContainEqual({
      unitId: "UOP-04",
      power: 3.9,
      needed: 4,
      machines: ["EQ-04", "EQ-05", "EQ-06"],
    })
  })

  it("leaves out a unit with no machine and one with an unfinished machine", () => {
    expect(found(machine("EQ-01", { duty: "" }))).toEqual([])
    expect(found(machine("EQ-01", { unitOperations: "UOP-02" }))).toEqual([])
    // The feeder of UOP-04 and UOP-05 has no power yet, so neither can be judged.
    expect(
      found(
        withCells(
          machine("EQ-06", { unitPower: null }),
          EQUIPMENT_SCHEDULE,
          "equipment",
          "EQ-05",
          { unitPower: 0 }
        )
      ).map(({ unitId }) => unitId)
    ).toEqual(["UOP-01"])
  })
})
