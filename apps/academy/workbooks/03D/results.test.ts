import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterEach, describe, expect, it, vi } from "vitest"

import { readCarried, toStore, type CarriedResult } from "@/lib/carried-result"
import { tableOf } from "@/lib/gate"
import { routes } from "@/lib/project-routes"
import { EQUIPMENT_DATASHEETS, EQUIPMENT_SCHEDULE } from "@/lib/tool-id"
import { sampleDatasheets, sampleSchedule } from "@/scripts/db/seed-equipment"

import { CUSTOM } from "./equipment"
import { results } from "./results"

const phase = routes["AC-PR-B"].phases.find(
  ({ workbook }) => workbook === "03D"
)!

// The sheet's ten machines with the IDs the app gives them.
const sheet = tableOf(sampleSchedule, "equipment").map((row, index) => ({
  id: `EQ-${String(index + 1).padStart(2, "0")}`,
  ...row,
}))

const sheets = tableOf(sampleDatasheets, "datasheets")

const resultsOf = (equipment: JsonObject[], datasheets = sheets) =>
  results({
    project: "HQCF Cassava Flour Line",
    phase,
    records: {
      [EQUIPMENT_SCHEDULE]: { equipment },
      [EQUIPMENT_DATASHEETS]: { datasheets },
    },
  })

// The peeler, with other cells on its row of P4.1 or on its datasheet.
const one = (machine: JsonObject, datasheet: JsonObject = {}): CarriedResult =>
  resultsOf(
    [{ ...sheet[1]!, ...machine }],
    [{ ...sheets[1]!, ...datasheet }]
  )[0]!

const statements = ({ requirements }: CarriedResult) =>
  requirements.map(({ statement }) => statement)

const parameters = ({ targets }: CarriedResult) =>
  targets.map(({ parameter }) => parameter)

describe("the results of the machines and their datasheets", () => {
  it("are its custom rows, in the order of the list", () => {
    expect(
      resultsOf(sheet).map(({ id, name, track }) => [id, name, track])
    ).toEqual([
      ["EQ-02", "Abrasive Drum Peeler (Food-Grade)", "AC-PD"],
      ["EQ-05", "Automated Hydraulic Dewatering Press", "AC-PD"],
      ["EQ-07", "Pneumatic Flash Dryer Column (18 m)", "AC-PD"],
    ])
  })

  it("are none for a screen nobody started", () => {
    expect(
      results({ project: "A line", phase, records: {} })
    ).toEqual([])
  })

  it("carry what the issue lists for EQ-02", () => {
    const peeler = resultsOf(sheet)[0]!

    expect(peeler).toMatchObject({
      duty: "1,150 kg/hr; <2% peel residue",
      problemStatement:
        'The line "HQCF Cassava Flour Line" needs a custom machine: Abrasive Drum Peeler (Food-Grade). Its duty is 1,150 kg/hr; <2% peel residue.',
      background:
        'Custom machine EQ-02 of "HQCF Cassava Flour Line", from P4 Equipment and utilities.',
    })
    expect(peeler.requirements).toEqual(
      [
        "Meet the design duty: 1,150 kg/hr; <2% peel residue.",
        "Use this material: AISI 304 SS.",
        "Fit the space kept for it in the line: 1800 x 1000 x 1350 mm (length x width x height).",
        "Connect to the line: 300x300 Chute; DN80 Peel Drain.",
        "Run on the plant's electrical supply: 400V / 3-Ph / 50Hz.",
        "Meet this hygiene and finish: SS304; Food-Grade Rollers.",
      ].map((statement) => ({ statement, priority: "F" }))
    )

    const atMost = (
      parameter: string,
      property: string,
      target: number,
      unit: string
    ) => ({
      parameter,
      property,
      comparison: "At most",
      target,
      unit,
      priority: "F",
    })

    expect(peeler.targets).toEqual([
      atMost("Maximum machine length", "Pr6 Mfg/Assy", 1800, "mm"),
      atMost("Maximum machine width", "Pr6 Mfg/Assy", 1000, "mm"),
      atMost("Maximum machine height", "Pr6 Mfg/Assy", 1350, "mm"),
      atMost("Maximum operating mass", "Pr6 Mfg/Assy", 610, "kg"),
      atMost("Maximum motor draw", "Pr7 Economic", 5.5, "kW"),
      {
        parameter: "Material",
        property: "Pr5 Safety/Reg",
        comparison: "Is",
        targetText: "AISI 304 SS",
        priority: "F",
      },
    ])
    expect(
      peeler.facts.map(({ label, value, unit }) =>
        unit ? [label, value, unit] : [label, value]
      )
    ).toEqual([
      ["Tag ID", "EQ-02"],
      ["Equipment Name", "Abrasive Drum Peeler (Food-Grade)"],
      ["Design Duty", "1,150 kg/hr; <2% peel residue"],
      ["Material of Constr.", "AISI 304 SS"],
      ["Unit Power", 5.5, "kW"],
      ["Quantity", 1],
      ["OEM vs. Custom Route", CUSTOM],
      ["Length", 1800, "mm"],
      ["Width", 1000, "mm"],
      ["Height", 1350, "mm"],
      ["Dry mass", 380, "kg"],
      ["Operating mass", 610, "kg"],
      ["Electrical Supply", "400V / 3-Ph / 50Hz"],
      ["Nozzle / Interface Spec", "300x300 Chute; DN80 Peel Drain"],
      ["Hygiene / Finish", "SS304; Food-Grade Rollers"],
    ])
  })

  it("ask nothing for the power 0 and the supply N/A of EQ-07", () => {
    const dryer = resultsOf(sheet)[2]!

    expect(parameters(dryer)).not.toContain("Maximum motor draw")
    expect(statements(dryer).join()).not.toContain("supply")
    expect(statements(dryer)).toHaveLength(5)
    // The facts still say what the row says.
    expect(dryer.facts).toContainEqual({
      key: "unitPower",
      label: "Unit Power",
      value: 0,
      unit: "kW",
    })
  })

  it("ask nothing for an empty cell, and for the space only with all three sizes", () => {
    const { requirements, targets, facts } = one(
      {},
      {
        height: null,
        operatingMass: null,
        dryMass: null,
        supply: "",
        interfaces: " ",
        finish: "n/a",
      }
    )

    expect(requirements.map(({ statement }) => statement)).toEqual([
      "Meet the design duty: 1,150 kg/hr; <2% peel residue.",
      "Use this material: AISI 304 SS.",
    ])
    expect(targets.map(({ parameter }) => parameter)).toEqual([
      "Maximum machine length",
      "Maximum machine width",
      "Maximum motor draw",
      "Material",
    ])
    expect(facts.map(({ key }) => key)).not.toContain("supply")
  })

  it("of two of one machine are one result, with the targets of one of them", () => {
    const two = resultsOf([{ ...sheet[1]!, quantity: 2 }])

    expect(two).toHaveLength(1)
    expect(two[0]!.facts).toContainEqual({
      key: "quantity",
      label: "Quantity",
      value: 2,
    })
    expect(two[0]!.targets).toEqual(one({}).targets)
    expect(two[0]!.requirements).toEqual(one({}).requirements)
  })

  it("of a machine without a datasheet hold what the schedule says", () => {
    const { id, facts, requirements, targets } = resultsOf(sheet, [])[0]!

    expect(id).toBe("EQ-02")
    expect(facts.map(({ key }) => key)).toEqual([
      "id",
      "name",
      "duty",
      "material",
      "unitPower",
      "quantity",
      "route",
    ])
    expect(requirements.map(({ statement }) => statement)).toEqual([
      "Meet the design duty: 1,150 kg/hr; <2% peel residue.",
      "Use this material: AISI 304 SS.",
    ])
    expect(targets.map(({ parameter }) => parameter)).toEqual([
      "Maximum motor draw",
      "Material",
    ])
  })

  it("end each sentence in one full stop", () => {
    const { problemStatement, requirements } = one({ duty: "Peels all day." })

    expect(problemStatement).toMatch(/Its duty is Peels all day\.$/)
    expect(requirements[0]!.statement).toBe(
      "Meet the design duty: Peels all day."
    )
  })
})

describe("what a result carries", () => {
  it("is the same after it is stored and read", () => {
    for (const result of resultsOf(sheet)) {
      expect(readCarried(toStore(result))).toEqual(result)
    }
  })

  it.each([
    ["a route that is no design", { track: "AC-RD" }],
    [
      "a priority that does not exist",
      { requirements: [{ statement: "Peel.", priority: "X" }] },
    ],
    [
      "a comparison with the cells of another",
      {
        targets: [
          {
            property: "Pr1 Function",
            comparison: "Is",
            parameter: "Rate",
            target: 5,
            priority: "F",
          },
        ],
      },
    ],
    ["a part nobody knows", { price: 5 }],
    ["no name", { name: " " }],
  ])("is refused with %s", (_what, wrong) => {
    expect(() => readCarried({ ...one({}), ...wrong })).toThrow()
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("includes all four screens, eight checks, and results of 03D, and opens Linked projects on AC-PR-B", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { registeredTools } = await import("@/lib/tools")
    const { allResults } = await import("@/workbooks/results")
    const { hasLinkedPage } = await import("@/lib/results")
    const { allGates } = await import("@/workbooks/gates")

    expect(
      registeredTools
        .filter(({ workbook }) => workbook === "03D")
        .map(({ id }) => id)
    ).toEqual(["03D-P4.1", "03D-P4.2", "03D-P4.3", "03D-P4.4"])
    expect(allGates["03D"]?.checks.map(({ id }) => id)).toEqual([
      "CHK-01",
      "CHK-02",
      "CHK-03",
      "CHK-04",
      "CHK-05",
      "CHK-06",
      "CHK-07",
      "CHK-08",
    ])
    expect(Object.keys(allResults)).toEqual(["03B", "03D"])
    expect(hasLinkedPage("AC-PR-B")).toBe(true)
    expect(hasLinkedPage("AC-PR-A")).toBe(true)
    expect(hasLinkedPage("AC-PD")).toBe(false)
  })

  it("while in development a new line has it, and a product design has not", async () => {
    const { hasLinkedPage } = await import("@/lib/results")

    expect(hasLinkedPage("AC-PR-B")).toBe(true)
    expect(hasLinkedPage("AC-PD")).toBe(false)
  })
})
