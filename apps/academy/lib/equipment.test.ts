import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { tableOf, type GateCheck } from "@/lib/gate"
import { startingLimits } from "@/lib/project-limits"
import { EQUIPMENT_DATASHEETS, EQUIPMENT_SCHEDULE } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleDesignBasis } from "@/scripts/db/seed-design-basis"
import { sampleDatasheets, sampleSchedule } from "@/scripts/db/seed-equipment"
import { equipmentDatasheets } from "@/workbooks/03D/equipment-datasheets"
import { equipmentSchedule } from "@/workbooks/03D/equipment-schedule"
import { BUY, CUSTOM } from "@/workbooks/03D/equipment"
import { unfinishedGate } from "@/workbooks/03D/gate"

import {
  datasheetValues,
  isSupply,
  machinesOf,
  peakText,
  scheduleValues,
} from "./equipment"

const withIds = (rows: JsonObject[], prefix: string): JsonObject[] =>
  rows.map((row, index) => ({
    id: `${prefix}-${String(index + 1).padStart(2, "0")}`,
    ...row,
  }))

// The sheet's machines and datasheets with the IDs the app gives them, and the units of
// the sample line.
const units = withIds(tableOf(sampleDesignBasis, "unitOperations"), "UOP")

const machines = withIds(tableOf(sampleSchedule, "equipment"), "EQ")

const sheets = withIds(tableOf(sampleDatasheets, "datasheets"), "DSH")

const change = (rows: JsonObject[], id: string, cells: JsonObject) =>
  rows.map((row) => (row.id === id ? { ...row, ...cells } : row))

const machine = (id: string, cells: JsonObject) => change(machines, id, cells)

const sheet = (id: string, cells: JsonObject) => change(sheets, id, cells)

const recordsOf = (
  equipment: JsonObject[] = machines,
  datasheets: JsonObject[] = sheets,
  unitOperations: JsonObject[] = units
) => ({
  [EQUIPMENT_SCHEDULE]: { equipment, units: unitOperations },
  [EQUIPMENT_DATASHEETS]: { datasheets },
})

// As the page has them: the units come with the saved screen, never with what is typed.
const scheduleOf = (equipment: JsonObject[], unitOperations = units) =>
  scheduleValues(
    { equipment },
    { records: recordsOf(machines, sheets, unitOperations) }
  )

const datasheetsWith = (
  datasheets: JsonObject[],
  equipment: JsonObject[] = machines
) => datasheetValues({ datasheets }, { records: recordsOf(equipment) })

const cellOf = (values: JsonObject, table: string, id: string, key: string) =>
  tableOf(values, table).find((row) => row.id === id)?.[key]

const run = (id: string, records: ReturnType<typeof recordsOf>) => {
  const check: GateCheck = unfinishedGate.checks.find((each) => each.id === id)!

  return check.run({ records, limits: startingLimits })
}

describe("power", () => {
  it("is each machine's times its quantity, and the installed power is their sum", () => {
    const values = scheduleOf(machines)

    expect(
      tableOf(values, "equipment").map(({ totalPower }) => totalPower)
    ).toEqual(["3", "5.5", "15", "2.2", "7.5", "3", "0", "4", "1.5", "18.5"])
    expect(values.installedPower).toBe("60.2 kW")
  })

  it("of two of EQ-04 is 4.4 kW, with 62.4 kW installed", () => {
    const values = scheduleOf(machine("EQ-04", { quantity: 2 }))

    expect(cellOf(values, "equipment", "EQ-04", "totalPower")).toBe("4.4")
    expect(values.installedPower).toBe("62.4 kW")
  })

  it("is without what decimals leave behind, with three decimals at most", () => {
    expect(
      machinesOf({
        equipment: [{ unitPower: 0.1, quantity: 3 }],
      })[0]!.totalPower
    ).toBe(0.3)
    expect(
      scheduleOf([{ name: "Pump", unitPower: 1.23456, quantity: 1 }])
        .installedPower
    ).toBe("1.235 kW")
  })

  it.each<[string, JsonObject]>([
    ["a missing power", { unitPower: null }],
    ["a power below 0", { unitPower: -1 }],
    ["no quantity", { quantity: null }],
    ["a quantity that is not whole", { quantity: 1.5 }],
  ])("counts %s as nothing in the sum", (_, cells) => {
    const values = scheduleOf(machine("EQ-04", cells))

    expect(cellOf(values, "equipment", "EQ-04", "totalPower")).toBe("-")
    expect(values.installedPower).toBe("58 kW")
  })
})

describe("the machines", () => {
  it("are counted, and a custom one needs a product project", () => {
    const values = scheduleOf(machines)

    expect(values).toMatchObject({
      machineCount: "10",
      boughtCount: "7",
      customCount: "3",
      unitsCovered: "5 of 5",
    })
    expect(cellOf(values, "equipment", "EQ-02", "productProject")).toBe(
      "Needs one"
    )
    expect(cellOf(values, "equipment", "EQ-01", "productProject")).toBe("-")
  })

  it("follow a machine that becomes custom", () => {
    const values = scheduleOf(machine("EQ-04", { route: CUSTOM }))

    expect(values).toMatchObject({ boughtCount: "6", customCount: "4" })
    expect(cellOf(values, "equipment", "EQ-04", "productProject")).toBe(
      "Needs one"
    )
  })

  it("are none on a new screen, though it opens on eight rows", () => {
    expect(
      scheduleOf(Array.from({ length: 8 }, () => ({ quantity: 1 })))
    ).toMatchObject({
      machineCount: "0",
      installedPower: "0 kW",
      unitsCovered: "0 of 5",
    })
  })

  it("cover a unit once one of them names it, and one may serve several", () => {
    expect(
      scheduleOf(machine("EQ-01", { unitOperations: null })).unitsCovered
    ).toBe("4 of 5")
    // EQ-04 still serves UOP-04, beside UOP-03.
    expect(
      scheduleOf(machine("EQ-05", { unitOperations: null })).unitsCovered
    ).toBe("5 of 5")
  })
})

describe("the peak wet-season case", () => {
  it("is one line, or - without an approved line", () => {
    expect(
      peakText({
        caseId: "SEN-02",
        scenario: "Peak Wet-Season",
        rawFeed: 1150,
        feedMoisture: 72,
        evapLoad: 244.732,
        thermalDuty: 185.44,
        elecLoad: 41.975,
        productOut: 298.354,
        sizingBasis: "Design Basis (P4)",
      })
    ).toBe(
      "1,150 kg/hr raw feed, 244.732 kg/hr of water to evaporate, 185.44 kW heat, 41.975 kW electricity"
    )
    expect(peakText(undefined)).toBe("-")
  })

  it("is left out where nobody read it, as in an earlier version", () => {
    expect(scheduleOf(machines)).not.toHaveProperty("peakCase")
    expect(scheduleValues({}, { records: {}, peak: "-" }).peakCase).toBe("-")
  })
})

describe("the datasheets", () => {
  it("name their machine, and are counted with the custom machines that have one", () => {
    const values = datasheetsWith(sheets)

    expect(cellOf(values, "datasheets", "DSH-02", "name")).toBe(
      "Abrasive Drum Peeler (Food-Grade)"
    )
    expect(
      tableOf(values, "datasheets").map(({ complete }) => complete)
    ).toEqual(Array(6).fill("Yes"))
    expect(values).toMatchObject({
      customWithout: "None",
      datasheetCount: "6",
      completeCount: "6 of 6",
      customCovered: "3 of 3",
    })
  })

  it("follow a machine that is renamed, becomes custom or is removed", () => {
    expect(
      cellOf(
        datasheetsWith(sheets, machine("EQ-02", { name: "Drum Peeler" })),
        "datasheets",
        "DSH-02",
        "name"
      )
    ).toBe("Drum Peeler")

    expect(
      datasheetsWith(sheets, machine("EQ-04", { route: CUSTOM }))
    ).toMatchObject({
      customWithout: "EQ-04: Progressive Cavity Mash Pump",
      customCovered: "3 of 4",
    })

    const gone = datasheetsWith(
      sheets,
      machines.filter(({ id }) => id !== "EQ-02")
    )

    expect(cellOf(gone, "datasheets", "DSH-02", "name")).toBe("-")
    expect(cellOf(gone, "datasheets", "DSH-02", "complete")).toBe("No")
  })

  it.each<[string, JsonObject]>([
    ["an empty cell", { finish: " " }],
    ["no machine", { machine: null }],
    ["a size of 0", { height: 0 }],
    ["an operating mass below the dry mass", { operatingMass: 300 }],
    ["a supply without phases", { supply: "400V" }],
    ["a machine that another one names", { machine: "EQ-01" }],
  ])("are not complete with %s", (_, cells) => {
    const values = datasheetsWith(sheet("DSH-02", cells))

    expect(cellOf(values, "datasheets", "DSH-02", "complete")).toBe("No")
    expect(cellOf(values, "datasheets", "DSH-03", "complete")).toBe("Yes")
  })
})

describe("an electrical supply", () => {
  it.each([
    "400V / 3-Ph / 50Hz",
    "400V / 3-Ph / 50Hz (VFD)",
    "400VAC / 3-Ph / 50Hz",
    "400 vdc / 1-Ph / 50Hz",
    "400v/3ph/50hz",
    " 230 V , 1 PH , 60 HZ ",
    "50Hz 3-phase 400V",
  ])("is %j", (text) => {
    expect(isSupply(text)).toBe(true)
  })

  it.each([
    "400V",
    "400V / 50Hz",
    "3-Ph / 50Hz",
    "400V / 3-Ph",
    "400V / 2-Ph / 50Hz",
    "400V / 13-Ph / 50Hz",
    "V / 3-Ph / Hz",
    "400VA / 3-Ph / 50Hz",
  ])("is not %j", (text) => {
    expect(isSupply(text)).toBe(false)
  })
})

describe("what is wrong as it is typed", () => {
  const records = recordsOf()

  const onSchedule = (equipment: JsonObject[]) =>
    typedProblems(
      EQUIPMENT_SCHEDULE,
      { equipment },
      {
        // As the page reads it, with the units of P3 in its list.
        fields: equipmentSchedule.fields.map((field) =>
          field.type === "table"
            ? {
                ...field,
                columns: field.columns.map((column) =>
                  column.type === "select" && column.multiple
                    ? {
                        ...column,
                        options: units.map(({ id }) => `${String(id)}: A unit`),
                      }
                    : column
                ),
              }
            : field
        ),
      },
      { records, limits: startingLimits }
    )

  const onSheets = (datasheets: JsonObject[], equipment = machines) =>
    typedProblems(
      EQUIPMENT_DATASHEETS,
      { datasheets },
      {
        fields: equipmentDatasheets.fields.map((field) =>
          field.type === "table"
            ? {
                ...field,
                columns: field.columns.map((column) =>
                  column.type === "select"
                    ? {
                        ...column,
                        options: equipment.map(
                          ({ id, name }) => `${String(id)}: ${String(name)}`
                        ),
                      }
                    : column
                ),
              }
            : field
        ),
      },
      { records: recordsOf(equipment), limits: startingLimits }
    )

  const at = (field: string, row: number, column: string, message: string) => ({
    field,
    row,
    column,
    message,
  })

  it("is nothing in the sample, and nothing in rows nobody has written in", () => {
    expect(onSchedule(machines)).toEqual([])
    expect(onSheets(sheets)).toEqual([])
    expect(
      onSchedule(Array.from({ length: 8 }, () => ({ quantity: 1 })))
    ).toEqual([])
  })

  it.each<[JsonObject, string, string]>([
    [{ unitPower: -1 }, "unitPower", "Enter 0 or more."],
    [{ quantity: 1.5 }, "quantity", "Enter a whole number above 0."],
    [{ quantity: 0 }, "quantity", "Enter a whole number above 0."],
    [
      { unitOperations: "UOP-09" },
      "unitOperations",
      "UOP-09 is not one of the options",
    ],
  ])("is %j of a machine", (cells, column, message) => {
    expect(onSchedule(machine("EQ-04", cells))).toEqual([
      at("equipment", 3, column, message),
    ])
  })

  it.each<[JsonObject, string, string]>([
    [{ length: 0 }, "length", "Must be more than 0"],
    [{ width: -1 }, "width", "Must be more than 0"],
    [{ height: 0 }, "height", "Must be more than 0"],
    [{ dryMass: 0 }, "dryMass", "Must be more than 0"],
    [{ operatingMass: 0 }, "operatingMass", "Must be more than 0"],
    [
      { operatingMass: 300 },
      "operatingMass",
      "The operating mass includes the machine. Enter at least the dry mass.",
    ],
    [
      { supply: "400V" },
      "supply",
      "Write voltage, phases and frequency, such as 400V / 3-Ph / 50Hz, or N/A.",
    ],
    [{ supply: "N/A" }, "supply", "This machine uses power. Write its supply."],
    [{ machine: "EQ-99" }, "machine", "EQ-99 is not one of the options"],
  ])("is %j of a datasheet", (cells, column, message) => {
    expect(onSheets(sheet("DSH-02", cells))).toEqual([
      at("datasheets", 1, column, message),
    ])
  })

  it("is not a mass that did not change, nor N/A for a machine without a motor", () => {
    expect(onSheets(sheet("DSH-02", { operatingMass: 380 }))).toEqual([])
    expect(onSheets(sheet("DSH-05", { supply: "n/a" }))).toEqual([])
  })

  it("is one machine on two datasheets, on both", () => {
    expect(onSheets(sheet("DSH-03", { machine: "EQ-02" }))).toEqual([
      at(
        "datasheets",
        1,
        "machine",
        "Datasheet DSH-02: the same Linked Tag as Datasheet DSH-03"
      ),
      at(
        "datasheets",
        2,
        "machine",
        "Datasheet DSH-03: the same Linked Tag as Datasheet DSH-02"
      ),
    ])
  })

  it("is too few rows", () => {
    expect(onSchedule(machines.slice(0, 7))).toEqual([
      { field: "equipment", message: "Add at least 8 rows." },
    ])
    expect(onSheets(sheets.slice(0, 5))).toEqual([
      { field: "datasheets", message: "Add at least 6 rows." },
    ])
  })
})

describe("the checks", () => {
  it("pass with the sample", () => {
    expect(
      ["CHK-01", "CHK-02", "CHK-03"].map((id) => run(id, recordsOf()))
    ).toEqual([
      { found: "10 machines, 7 bought, 3 custom, 60.2 kW installed" },
      { found: "5 of 5" },
      { found: "6 of 6 complete, 3 of 3 custom machines" },
    ])
  })

  it("CHK-01 says too few machines first, then those that are not complete", () => {
    expect(
      run("CHK-01", recordsOf(machine("EQ-03", { duty: "" }).slice(0, 7)))
        .problem
    ).toBe("Only 7 of 8 machines. Not complete: EQ-03.")
  })

  it.each<JsonObject>([
    { unitPower: -1 },
    { quantity: 1.5 },
    { unitOperations: "UOP-09" },
  ])("CHK-01 does not take %j as an answer", (cells) => {
    expect(run("CHK-01", recordsOf(machine("EQ-03", cells))).problem).toBe(
      "Not complete: EQ-03."
    )
  })

  it("CHK-01 names five at most", () => {
    expect(
      run(
        "CHK-01",
        recordsOf(machines.map((row) => ({ ...row, material: null })))
      ).problem
    ).toBe("Not complete: EQ-01, EQ-02, EQ-03, EQ-04, EQ-05 and 5 more.")
  })

  it("CHK-02 names a unit with no machine, and fails with no unit", () => {
    expect(
      run(
        "CHK-02",
        recordsOf(
          machines.map((row) => ({
            ...row,
            unitOperations: String(row.unitOperations)
              .split(", ")
              .filter((unit) => unit !== "UOP-04")
              .join(", "),
          }))
        )
      )
    ).toEqual({ found: "4 of 5", problem: "No machine for: UOP-04." })
    expect(run("CHK-02", recordsOf(machines, sheets, []))).toEqual({
      found: "0 of 0",
      problem: "No unit operations to cover.",
    })
  })

  it("CHK-03 says too few datasheets, and each that is not complete", () => {
    // Without the blower's, whose unit the dryer serves too.
    expect(
      run(
        "CHK-03",
        recordsOf(machines, sheet("DSH-02", { finish: "" }).slice(0, 5))
      ).problem
    ).toBe("Only 5 of 6 datasheets. Not complete: DSH-02.")
  })

  it("CHK-03 names a custom machine without one", () => {
    expect(
      run("CHK-03", recordsOf(machine("EQ-04", { route: CUSTOM })))
    ).toEqual({
      found: "6 of 6 complete, 3 of 4 custom machines",
      problem: "Custom machine without a datasheet: EQ-04.",
    })
  })

  it("CHK-03 names a unit none of whose machines has one", () => {
    // The grater's datasheet is for the pump's neighbour, and UOP-03 has no other.
    expect(
      run("CHK-03", recordsOf(machines, sheet("DSH-03", { machine: "EQ-06" })))
        .problem
    ).toBe("No datasheet for any machine of: UOP-03.")
  })

  it("CHK-03 does not take a machine that is gone, or bought instead", () => {
    expect(
      run("CHK-03", recordsOf(machines.filter(({ id }) => id !== "EQ-05")))
        .problem
    ).toBe("Not complete: DSH-04. No datasheet for any machine of: UOP-04.")
    expect(run("CHK-03", recordsOf(machine("EQ-05", { route: BUY })))).toEqual({
      found: "6 of 6 complete, 2 of 2 custom machines",
    })
  })

  it("fail with nothing filled in", () => {
    const none = { records: {}, limits: startingLimits }

    expect(
      unfinishedGate.checks.map((check) => check.run(none).problem)
    ).toEqual([
      "Only 0 of 8 machines.",
      "No unit operations to cover.",
      "Only 0 of 6 datasheets.",
    ])
  })
})
