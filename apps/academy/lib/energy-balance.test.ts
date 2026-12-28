import type { JsonObject } from "@imhogen/engine/db/schema"
import { chartOf } from "@imhogen/engine/fields/chart"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { chartValues } from "@imhogen/ui/lib/chart-values"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import "@/lib/tools"

import {
  energyBalanceOf,
  energyBalanceProblems,
  energyBalanceValues,
  energyClosure,
  energyMessages,
  evaporationHeat,
  seasonalCasesOf,
} from "@/lib/energy-balance"
import { mebSummaryValues } from "@/lib/meb-summary"
import {
  limitFieldsOf,
  startingLimits,
  type LimitsNow,
} from "@/lib/project-limits"
import { DESIGN_BASIS, ENERGY_BALANCE, MASS_BALANCE } from "@/lib/tool-id"
import { sampleDesignBasis } from "@/scripts/db/seed-design-basis"
import {
  sampleEnergyBalance,
  sampleMebSummary,
} from "@/scripts/db/seed-energy-balance"
import { sampleMassBalance } from "@/scripts/db/seed-mass-balance"
import {
  energyBalanceClosed,
  heatCoversEvaporationAndLosses,
  peakCarriesMargin,
} from "@/workbooks/03C/gate"
import { mebSummary } from "@/workbooks/03C/meb-summary"

const rowsOf = z.array(z.record(z.string(), z.json()))

const p31Sample = withGivenIds(DESIGN_BASIS, undefined, sampleDesignBasis)

const p32Sample = withGivenIds(MASS_BALANCE, undefined, sampleMassBalance)

const p33Sample = sampleEnergyBalance

const sampleLimits: LimitsNow = {
  ...startingLimits,
  balance_closure_limit: 0.5,
  seasonal_margin: 15,
}

const withEnergyRow = (
  payload: JsonObject,
  unitId: string,
  patch: JsonObject
): JsonObject => ({
  ...payload,
  energyBalances: rowsOf
    .parse(payload.energyBalances)
    .map((row) => (row.id === unitId ? { ...row, ...patch } : row)),
})

const withFactorRow = (
  payload: JsonObject,
  caseId: string,
  patch: JsonObject
): JsonObject => ({
  ...payload,
  seasonalFactors: rowsOf
    .parse(payload.seasonalFactors)
    .map((row) => (row.id === caseId ? { ...row, ...patch } : row)),
})

const withStreamRow = (
  payload: JsonObject,
  index: number,
  patch: JsonObject
): JsonObject => ({
  ...payload,
  streams: rowsOf
    .parse(payload.streams)
    .map((row, at) => (at === index ? { ...row, ...patch } : row)),
})

// The sample with a copy of one of its streams, whose temperature is empty.
const withUnfinishedCopy = (index: number): JsonObject => {
  const streams = rowsOf.parse(p32Sample.streams)

  return {
    ...p32Sample,
    streams: [...streams, { ...streams[index], id: "S-12", temperature: "" }],
  }
}

describe("energyClosure", () => {
  it.each([
    ["UOP-01", 4.5, 0, 3.8, 0.7, 4.5, 0, true],
    ["UOP-02", 5.5, 0, 4.7, 0.8, 5.5, 0, true],
    ["UOP-03", 15, 0, 12.8, 2.2, 15, 0, true],
    ["UOP-04", 4, 0, 3.4, 0.6, 4, 0, true],
    ["UOP-05", 7.5, 152, 139.5, 20, 159.5, 0, true],
    ["UOP-05 loss 22", 7.5, 152, 139.5, 22, 159.5, 1.253918, false],
    ["zero energy unit", 0, 0, 0, 0, 0, 0, true],
    ["zero in with duty", 0, 0, 2, 0, 0, null, false],
    ["zero in with loss", 0, 0, 0, 1, 0, null, false],
  ])(
    "%s: total=%d, error=%s, closed=%s",
    (_name, elec, heat, useful, loss, totalIn, error, isClosed) => {
      const result = energyClosure(elec, heat, useful, loss, 0.5)

      expect(result.totalIn).toBe(totalIn)
      expect(result.error).toBe(error)
      expect(result.isClosed).toBe(isClosed)
    }
  )
})

describe("energyBalanceValues and totals", () => {
  it("works out all sample totals, rows and seasonal cases", () => {
    const live = energyBalanceValues(p33Sample, {
      limits: sampleLimits,
      records: { [DESIGN_BASIS]: p31Sample, [MASS_BALANCE]: p32Sample },
    })

    expect(live).toMatchObject({
      electricityIn: "36.5 kW",
      heatIn: "152 kW",
      totalEnergyIn: "188.5 kW",
      usefulDutyTotal: "164.2 kW",
      lossesTotal: "24.3 kW",
      plantEnergyError: "0.000%",
      unitsClosed: "5 of 5",
      leastEvapHeat: "125.8 kW",
    })

    expect(rowsOf.parse(live.energyBalances)).toEqual([
      {
        unitOperation: "100-WSH: Rotary Drum Washer",
        totalIn: "4.5",
        closureError: "0.000%",
        energyGate: "Closed",
      },
      {
        unitOperation: "200-PEL: Abrasive Drum Peeler",
        totalIn: "5.5",
        closureError: "0.000%",
        energyGate: "Closed",
      },
      {
        unitOperation: "300-GRT: Hammer-Mill Grater",
        totalIn: "15",
        closureError: "0.000%",
        energyGate: "Closed",
      },
      {
        unitOperation: "400-PRS: Hydraulic Dewatering Press",
        totalIn: "4",
        closureError: "0.000%",
        energyGate: "Closed",
      },
      {
        unitOperation: "500-DRY: Pneumatic Flash Dryer",
        totalIn: "159.5",
        closureError: "0.000%",
        energyGate: "Closed",
      },
    ])

    expect(rowsOf.parse(live.seasonalCases)).toEqual([
      {
        caseId: "SEN-01",
        scenario: "Nominal Dry-Season Baseline",
        rawFeed: "1,000",
        feedMoisture: "68.0%",
        evapLoad: "200.6",
        thermalDuty: "152",
        elecLoad: "36.5",
        productOut: "295.4",
        sizingBasis: "Baseline",
      },
      {
        caseId: "SEN-02",
        scenario: "Peak Wet-Season",
        rawFeed: "1,150",
        feedMoisture: "72.0%",
        evapLoad: "244.732",
        thermalDuty: "185.44",
        elecLoad: "41.975",
        productOut: "298.354",
        sizingBasis: "Design Basis (P4)",
      },
      {
        caseId: "SEN-03",
        scenario: "Turn-Down Minimum",
        rawFeed: "650",
        feedMoisture: "65.0%",
        evapLoad: "120.36",
        thermalDuty: "94.24",
        elecLoad: "27.375",
        productOut: "200.872",
        sizingBasis: "Turn-Down Check",
      },
    ])
  })

  it("shows 1.254% Unbalanced and 1.061% plant error when UOP-05 loss is 22", () => {
    const edited = withEnergyRow(p33Sample, "UOP-05", { loss: 22 })

    const live = energyBalanceValues(edited, {
      limits: sampleLimits,
      records: { [DESIGN_BASIS]: p31Sample, [MASS_BALANCE]: p32Sample },
    })

    expect(rowsOf.parse(live.energyBalances)[4]).toMatchObject({
      totalIn: "159.5",
      closureError: "1.254%",
      energyGate: "Unbalanced",
    })
    expect(live.plantEnergyError).toBe("1.061%")
    expect(live.unitsClosed).toBe("4 of 5")
  })

  it("shows 1,200 peak feed at 20% margin, 40.15 kW at 1.1 peak electrical factor, and '-' for missing inputs", () => {
    const at20 = seasonalCasesOf(p33Sample, p31Sample, p32Sample, {
      ...sampleLimits,
      seasonal_margin: 20,
    })

    expect(at20.peak.rawFeed).toBe(1200)

    const lowElec = energyBalanceValues(
      withFactorRow(p33Sample, "SEN-02", { electricalFactor: 1.1 }),
      {
        limits: sampleLimits,
        records: { [DESIGN_BASIS]: p31Sample, [MASS_BALANCE]: p32Sample },
      }
    )

    expect(rowsOf.parse(lowElec.seasonalCases)[1]?.elecLoad).toBe("40.15")

    const empty = energyBalanceValues(
      {
        energyBalances: [{ id: "UOP-01" }],
      },
      {
        limits: sampleLimits,
        records: { [DESIGN_BASIS]: p31Sample },
      }
    )

    expect(rowsOf.parse(empty.energyBalances)[0]).toMatchObject({
      totalIn: "-",
      closureError: "-",
      energyGate: "-",
    })
    expect(empty.electricityIn).toBe("-")
    expect(empty.plantEnergyError).toBe("-")
    expect(rowsOf.parse(empty.seasonalCases)[1]?.rawFeed).toBe("-")
  })

  it("sums each plant column over all units and shows '-' when a unit misses a cell", () => {
    // Dryer loss empty: Heat in stays 152 kW, Losses and Plant energy error show "-".
    const missingLoss = withEnergyRow(p33Sample, "UOP-05", { loss: "" })

    const liveLoss = energyBalanceValues(missingLoss, {
      limits: sampleLimits,
      records: { [DESIGN_BASIS]: p31Sample, [MASS_BALANCE]: p32Sample },
    })

    expect(liveLoss).toMatchObject({
      electricityIn: "36.5 kW",
      heatIn: "152 kW",
      totalEnergyIn: "188.5 kW",
      usefulDutyTotal: "164.2 kW",
      lossesTotal: "-",
      plantEnergyError: "-",
      unitsClosed: "4 of 5",
    })

    const summaryMissingLoss = rowsOf.parse(
      mebSummaryValues(sampleMebSummary, {
        limits: sampleLimits,
        records: {
          [DESIGN_BASIS]: p31Sample,
          [MASS_BALANCE]: p32Sample,
          [ENERGY_BALANCE]: missingLoss,
        },
      }).mebSummary
    )

    expect(summaryMissingLoss[3]).toMatchObject({
      value: "-",
      status: "Failed",
    })

    // Dryer heat empty: Heat in, Total energy in, Plant energy error and all Thermal Duty show "-".
    const missingHeat = withEnergyRow(p33Sample, "UOP-05", { thermalIn: "" })

    const liveHeat = energyBalanceValues(missingHeat, {
      limits: sampleLimits,
      records: { [DESIGN_BASIS]: p31Sample, [MASS_BALANCE]: p32Sample },
    })

    expect(liveHeat).toMatchObject({
      electricityIn: "36.5 kW",
      heatIn: "-",
      totalEnergyIn: "-",
      plantEnergyError: "-",
      unitsClosed: "4 of 5",
    })
    expect(
      rowsOf.parse(liveHeat.seasonalCases).map((row) => row.thermalDuty)
    ).toEqual(["-", "-", "-"])
    expect(
      rowsOf.parse(liveHeat.seasonalCases).map((row) => row.elecLoad)
    ).toEqual(["36.5", "41.975", "27.375"])

    const summaryMissingHeat = rowsOf.parse(
      mebSummaryValues(sampleMebSummary, {
        limits: sampleLimits,
        records: {
          [DESIGN_BASIS]: p31Sample,
          [MASS_BALANCE]: p32Sample,
          [ENERGY_BALANCE]: missingHeat,
        },
      }).mebSummary
    )

    expect(summaryMissingHeat[3]).toMatchObject({
      value: "-",
      status: "Failed",
    })
  })

  it("shows '-' for Evap Load and Least heat when an Evaporated water stream is unfinished", () => {
    // S-06 (index 5) is Dryer Exhaust Vapor (Evaporated water); leave its temperature empty.
    const unfinishedEvap = withStreamRow(p32Sample, 5, { temperature: "" })

    const live = energyBalanceValues(p33Sample, {
      limits: sampleLimits,
      records: { [DESIGN_BASIS]: p31Sample, [MASS_BALANCE]: unfinishedEvap },
    })

    expect(live.leastEvapHeat).toBe("-")
    expect(rowsOf.parse(live.seasonalCases).map((row) => row.evapLoad)).toEqual(
      ["-", "-", "-"]
    )
  })
})

describe("CHK-05, CHK-06 and CHK-07", () => {
  const runChecks = (
    p33: JsonObject = p33Sample,
    {
      p31 = p31Sample,
      p32 = p32Sample,
      limits = sampleLimits,
    }: { p31?: JsonObject; p32?: JsonObject; limits?: LimitsNow } = {}
  ) => {
    const work = {
      limits,
      records: {
        [DESIGN_BASIS]: p31,
        [MASS_BALANCE]: p32,
        [ENERGY_BALANCE]: p33,
      },
    }

    return {
      chk05: energyBalanceClosed.run(work),
      chk06: heatCoversEvaporationAndLosses.run(work),
      chk07: peakCarriesMargin.run(work),
    }
  }

  it("passes all three checks on the sample with exact found strings", () => {
    const { chk05, chk06, chk07 } = runChecks()

    expect(chk05).toEqual({
      found: "5 of 5 units closed, plant error 0.000%",
    })
    expect(chk06).toEqual({
      found: "139.5 kW for 125.8 kW of evaporation",
    })
    expect(chk07).toEqual({
      found: "Peak feed 1,150 kg/hr",
    })
  })

  it("CHK-05 fails for missing units, incomplete row, unbalanced unit and unbalanced plant", () => {
    const noUnits = runChecks(p33Sample, {
      p31: { ...p31Sample, unitOperations: [] },
    }).chk05

    expect(noUnits.problem).toBe("No unit operations on P3.1.")

    const incomplete = runChecks(
      withEnergyRow(p33Sample, "UOP-03", { usefulDuty: "" })
    ).chk05

    expect(incomplete.problem).toBe("Not complete: UOP-03.")

    const unbalanced = runChecks(
      withEnergyRow(p33Sample, "UOP-05", { loss: 22 })
    ).chk05

    expect(unbalanced.problem).toBe(
      "UOP-05 does not balance: 1.254% off. The plant does not balance: 1.061% off."
    )

    const zeroInWithLoss = runChecks(
      withEnergyRow(p33Sample, "UOP-01", {
        electricalIn: 0,
        thermalIn: 0,
        usefulDuty: 0,
        loss: 1,
      })
    ).chk05

    expect(zeroInWithLoss.problem).toContain(
      "UOP-01 does not balance: energy out with no energy in."
    )
  })

  it("CHK-05 passes for a unit with zero energy in and zero out", () => {
    const zeroUnit = withEnergyRow(p33Sample, "UOP-01", {
      electricalIn: 0,
      thermalIn: 0,
      usefulDuty: 0,
      loss: 0,
    })

    expect(runChecks(zeroUnit).chk05.problem).toBeUndefined()
  })

  it("CHK-06 enforces latent heat evaporation and ambient heat loss rules", () => {
    expect(evaporationHeat(200.6)).toBe(125.765056)

    // Useful 125, loss 34.5 -> Closed, fails evaporation heat.
    const lowUseful = runChecks(
      withEnergyRow(p33Sample, "UOP-05", { usefulDuty: 125, loss: 34.5 })
    )

    expect(lowUseful.chk05.problem).toBeUndefined()
    expect(lowUseful.chk06.problem).toBe(
      "UOP-05 needs at least 125.8 kW to evaporate its water, and has 125."
    )

    // Useful 145.5, loss 14 -> Closed, fails 10% ambient loss (15.2 kW).
    const lowLoss = runChecks(
      withEnergyRow(p33Sample, "UOP-05", { usefulDuty: 145.5, loss: 14 })
    )

    expect(lowLoss.chk05.problem).toBeUndefined()
    expect(lowLoss.chk06.problem).toBe(
      "UOP-05 loses 14 kW. With the heat loss factor of 10% it is at least 15.2 kW."
    )

    // Useful 144.3, loss 15.2 -> passes both.
    const exactBoundary = runChecks(
      withEnergyRow(p33Sample, "UOP-05", { usefulDuty: 144.3, loss: 15.2 })
    )

    expect(exactBoundary.chk05.problem).toBeUndefined()
    expect(exactBoundary.chk06.problem).toBeUndefined()

    // Unit with no heat in and no evaporated water -> nothing to check.
    const noThermalNoEvap = runChecks(
      withEnergyRow(p33Sample, "UOP-05", {
        electricalIn: 7.5,
        thermalIn: 0,
        usefulDuty: 6.5,
        loss: 1,
      }),
      {
        p32: {
          ...p32Sample,
          streams: rowsOf
            .parse(p32Sample.streams)
            .filter((s) => s.role !== "Evaporated water"),
        },
      }
    )

    expect(noThermalNoEvap.chk06.problem).toBeUndefined()

    // Missing PDB-06 heat loss factor.
    const noPdb06 = runChecks(p33Sample, {
      p31: {
        ...p31Sample,
        designBasis: rowsOf
          .parse(p31Sample.designBasis)
          .map((row) => (row.id === "PDB-06" ? { ...row, value: "" } : row)),
      },
    })

    expect(noPdb06.chk06.problem).toBe("The heat loss factor is not filled in.")
  })

  it("CHK-07 checks completeness, peak factors against margin, skips 0 nominal loads and ignores product factor", () => {
    // Missing turn-down load.
    expect(runChecks({ ...p33Sample, turndownLoad: "" }).chk07.problem).toBe(
      "The seasonal values are not complete."
    )

    // Peak evaporation factor 1.1 below 1.15.
    expect(
      runChecks(withFactorRow(p33Sample, "SEN-02", { evapFactor: 1.1 })).chk07
        .problem
    ).toBe("The evaporation factor of the peak case is 1.1, below 1.15.")

    // Peak thermal factor 1.1 below 1.15.
    expect(
      runChecks(withFactorRow(p33Sample, "SEN-02", { thermalFactor: 1.1 }))
        .chk07.problem
    ).toBe("The thermal factor of the peak case is 1.1, below 1.15.")

    // Peak electrical factor 1.1 below 1.15.
    expect(
      runChecks(withFactorRow(p33Sample, "SEN-02", { electricalFactor: 1.1 }))
        .chk07.problem
    ).toBe("The electrical factor of the peak case is 1.1, below 1.15.")

    // Unfinished dryer heat does NOT treat nominal thermal as 0 (still compares thermalFactor).
    const missingHeatLowThermal = withFactorRow(
      withEnergyRow(p33Sample, "UOP-05", { thermalIn: "" }),
      "SEN-02",
      { thermalFactor: 1.1 }
    )

    expect(runChecks(missingHeatLowThermal).chk07.problem).toBe(
      "The thermal factor of the peak case is 1.1, below 1.15."
    )

    // Unfinished evaporated water stream does NOT treat nominal evap as 0 and fails CHK-06.
    const unfinishedEvap = withStreamRow(p32Sample, 5, { temperature: "" })

    const withUnfinishedEvap = runChecks(
      withFactorRow(p33Sample, "SEN-02", { evapFactor: 1.1 }),
      { p32: unfinishedEvap }
    )

    expect(withUnfinishedEvap.chk06).toEqual({
      found: "-",
      problem: "The evaporated water streams are not complete.",
    })
    expect(withUnfinishedEvap.chk07.problem).toBe(
      "The evaporation factor of the peak case is 1.1, below 1.15."
    )

    // Margin raised to 20% -> electrical factor 1.15 fails against 1.2.
    expect(
      runChecks(p33Sample, {
        limits: { ...sampleLimits, seasonal_margin: 20 },
      }).chk07
    ).toEqual({
      found: "Peak feed 1,200 kg/hr",
      problem: "The electrical factor of the peak case is 1.15, below 1.2.",
    })

    // Product factor below 1.15 is NOT compared.
    expect(
      runChecks(withFactorRow(p33Sample, "SEN-02", { productFactor: 0.9 }))
        .chk07.problem
    ).toBeUndefined()

    // A load that is 0 in the nominal case is not compared (thermalIn = 0 everywhere).
    const allElectric = withEnergyRow(p33Sample, "UOP-05", {
      electricalIn: 7.5,
      thermalIn: 0,
      usefulDuty: 6.5,
      loss: 1,
    })

    expect(
      runChecks(withFactorRow(allElectric, "SEN-02", { thermalFactor: 0.5 }))
        .chk07.problem
    ).toBeUndefined()
  })

  it("CHK-07 tells an unfinished raw material stream from none at all", () => {
    expect(runChecks(p33Sample, { p32: withUnfinishedCopy(0) }).chk07).toEqual({
      found: "No peak feed",
      problem: "The raw material streams are not complete.",
    })

    expect(
      runChecks(p33Sample, {
        p32: withStreamRow(p32Sample, 0, { role: "" }),
      }).chk07
    ).toEqual({
      found: "No peak feed",
      problem: "No raw material stream on P3.2.",
    })
  })

  it("caps failure lists at 5 items with 'and N more'", () => {
    const manyUnits = Array.from({ length: 8 }, (_, index) => ({
      id: `UOP-0${index + 1}`,
      name: `Unit ${index + 1}`,
      function: "Process",
      temperature: 28,
      pressure: 1.01,
      buffer: "None",
      sourcing: "OEM / COTS",
      tagged: "Yes",
    }))

    const unbalancedAll = {
      ...p33Sample,
      energyBalances: manyUnits.map(({ id }) => ({
        id,
        electricalIn: 10,
        thermalIn: 0,
        usefulDuty: 8,
        loss: 1,
      })),
    }

    const chk05 = energyBalanceClosed.run({
      limits: sampleLimits,
      records: {
        [DESIGN_BASIS]: { ...p31Sample, unitOperations: manyUnits },
        [MASS_BALANCE]: p32Sample,
        [ENERGY_BALANCE]: unbalancedAll,
      },
    })

    expect(chk05.problem).toContain("and 3 more.")
  })
})

describe("validation messages", () => {
  it("reports exact messages for every out-of-range value", () => {
    const negativePower = energyBalanceProblems(
      withEnergyRow(p33Sample, "UOP-01", { electricalIn: -1 })
    )

    expect(negativePower).toEqual([
      {
        field: "energyBalances",
        row: 0,
        column: "electricalIn",
        message: energyMessages.power,
      },
    ])

    for (const bad of [0, -5, 100.1]) {
      expect(
        energyBalanceProblems({ ...p33Sample, turndownLoad: bad })
      ).toEqual([
        {
          field: "turndownLoad",
          message: "Enter a number above 0, up to 100.",
        },
      ])
    }

    expect(
      energyBalanceProblems(
        withFactorRow(p33Sample, "SEN-02", { evapFactor: 0 })
      )
    ).toEqual([
      {
        field: "seasonalFactors",
        row: 0,
        column: "evapFactor",
        message: "Enter a number above 0.",
      },
    ])

    expect(
      energyBalanceProblems(
        withFactorRow(p33Sample, "SEN-03", { electricalFactor: 1.05 })
      )
    ).toEqual([
      {
        field: "seasonalFactors",
        row: 1,
        column: "electricalFactor",
        message:
          "At turn-down a load is not more than nominal. Enter 1 or less.",
      },
    ])

    for (const bad of [-1, 100]) {
      expect(
        energyBalanceProblems(
          withFactorRow(p33Sample, "SEN-02", { feedMoisture: bad })
        )
      ).toEqual([
        {
          field: "seasonalFactors",
          row: 0,
          column: "feedMoisture",
          message: "Enter 0 or more, and less than 100.",
        },
      ])
    }

    for (const bad of ["0", "120"]) {
      const parsed = limitFieldsOf("seasonal_margin").safeParse({
        value: bad,
        reason: "Changed",
      })

      expect(parsed.success).toBe(false)
      expect(parsed.error?.issues[0]?.message).toBe(
        "Enter a number from 1 to 100."
      )
    }
  })
})

describe("MEB Summary & Parity and chart", () => {
  it("computes all six summary rows, parity rows and two-series bar chart", () => {
    const live = mebSummaryValues(sampleMebSummary, {
      limits: sampleLimits,
      records: {
        [DESIGN_BASIS]: p31Sample,
        [MASS_BALANCE]: p32Sample,
        [ENERGY_BALANCE]: p33Sample,
      },
    })

    expect(rowsOf.parse(live.mebSummary)).toEqual([
      { value: "8 of 8", target: "All locked", status: "Passed" },
      { value: "0.000", target: "At most 0.5%", status: "Passed" },
      { value: "0.000", target: "At most 0.5%", status: "Passed" },
      { value: "0.000", target: "At most 0.5%", status: "Passed" },
      { value: "1,150", target: "Nominal feed + 15%", status: "Passed" },
      { value: "295.4", target: "At most 12% moisture", status: "Passed" },
    ])

    expect(rowsOf.parse(live.unitParity)).toEqual([
      {
        unitOperation: "100-WSH: Rotary Drum Washer",
        massIn: "2,500",
        massOut: "2,500",
        error: "0.000%",
      },
      {
        unitOperation: "200-PEL: Abrasive Drum Peeler",
        massIn: "1,000",
        massOut: "1,000",
        error: "0.000%",
      },
      {
        unitOperation: "300-GRT: Hammer-Mill Grater",
        massIn: "850",
        massOut: "850",
        error: "0.000%",
      },
      {
        unitOperation: "400-PRS: Hydraulic Dewatering Press",
        massIn: "850",
        massOut: "850",
        error: "0.000%",
      },
      {
        unitOperation: "500-DRY: Pneumatic Flash Dryer",
        massIn: "496",
        massOut: "496",
        error: "0.000%",
      },
    ])

    // Verify chart draws 5 points with two bar series through chartValues (browser path).
    const chartField = mebSummary.fields.find(
      (field) => field.key === "massBalanceChart"
    )

    expect(chartField?.type).toBe("diagram")

    if (chartField?.type === "diagram" && chartField.kind === "chart") {
      const formState = {
        sizingNotes: String(sampleMebSummary.sizingNotes),
      }

      const merged = chartValues(mebSummary.fields, {
        saved: formState,
        typed: formState,
        held: formState,
        live,
        lastNumber: () => 0,
      })

      const drawing = chartOf(mebSummary.fields, chartField, merged)

      expect(drawing.points).toHaveLength(5)
      expect(drawing.series).toEqual([
        { label: "Mass In (kg/hr)", as: "bars" },
        { label: "Mass Out (kg/hr)", as: "bars" },
      ])
      expect(drawing.points[0]?.values).toEqual([
        { value: 2500, isWrong: false },
        { value: 2500, isWrong: false },
      ])
    }
  })

  it("fails MEB-03 and MEB-06 when S-07 water is 45 while MEB-02 stays Passed", () => {
    const wetProduct = withStreamRow(p32Sample, 6, { water: 45 })

    const live = mebSummaryValues(sampleMebSummary, {
      limits: sampleLimits,
      records: {
        [DESIGN_BASIS]: p31Sample,
        [MASS_BALANCE]: wetProduct,
        [ENERGY_BALANCE]: p33Sample,
      },
    })

    const summary = rowsOf.parse(live.mebSummary)

    expect(summary[1]).toMatchObject({ status: "Passed" })
    expect(summary[2]).toMatchObject({ value: "4.068", status: "Failed" })
    expect(summary[5]).toMatchObject({ value: "305", status: "Failed" })
  })

  it("shows '-' for the product here and on P3.3 while a second Product stream is unfinished", () => {
    const around = {
      limits: sampleLimits,
      records: {
        [DESIGN_BASIS]: p31Sample,
        [MASS_BALANCE]: withUnfinishedCopy(6),
        [ENERGY_BALANCE]: p33Sample,
      },
    }

    const summary = rowsOf.parse(
      mebSummaryValues(sampleMebSummary, around).mebSummary
    )

    const cases = rowsOf.parse(
      energyBalanceValues(p33Sample, around).seasonalCases
    )

    expect(summary[5]).toMatchObject({ value: "-", status: "Failed" })
    expect(cases.map(({ productOut }) => productOut)).toEqual(["-", "-", "-"])
  })

  it("shows '-' and Failed when upstream screens are empty", () => {
    const live = mebSummaryValues(
      {},
      {
        limits: sampleLimits,
        records: {},
      }
    )

    const summary = rowsOf.parse(live.mebSummary)

    expect(summary.map((row) => [row.value, row.status])).toEqual([
      ["0 of 6", "Failed"],
      ["-", "Failed"],
      ["-", "Failed"],
      ["-", "Failed"],
      ["-", "Failed"],
      ["-", "Failed"],
    ])
  })

  it("ignores removed units in energyBalanceOf", () => {
    const withoutUop02 = {
      ...p31Sample,
      unitOperations: rowsOf
        .parse(p31Sample.unitOperations)
        .filter((u) => u.id !== "UOP-02"),
    }

    const summary = energyBalanceOf(p33Sample, withoutUop02, p32Sample, 0.5)

    expect(summary.units.map((u) => u.unitId)).toEqual([
      "UOP-01",
      "UOP-03",
      "UOP-04",
      "UOP-05",
    ])
    expect(summary.plant.electricalIn).toBe(31)
  })
})
