import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import {
  DESIGN_BASIS,
  ENERGY_BALANCE,
  MASS_BALANCE,
  MEB_SUMMARY,
} from "@/lib/tool-id"

import type { SeedPerson } from "./seed-data"
import { sampleDesignBasis } from "./seed-design-basis"
import { sampleMassBalance } from "./seed-mass-balance"

// The screens P3.3 and P3.4 of the cassava flour line as workbook 03C has them.
export const sampleEnergyBalance: JsonObject = {
  energyBalances: [
    {
      id: "UOP-01",
      electricalIn: 4.5,
      thermalIn: 0,
      usefulDuty: 3.8,
      loss: 0.7,
    },
    {
      id: "UOP-02",
      electricalIn: 5.5,
      thermalIn: 0,
      usefulDuty: 4.7,
      loss: 0.8,
    },
    {
      id: "UOP-03",
      electricalIn: 15,
      thermalIn: 0,
      usefulDuty: 12.8,
      loss: 2.2,
    },
    {
      id: "UOP-04",
      electricalIn: 4,
      thermalIn: 0,
      usefulDuty: 3.4,
      loss: 0.6,
    },
    {
      id: "UOP-05",
      electricalIn: 7.5,
      thermalIn: 152,
      usefulDuty: 139.5,
      loss: 20,
    },
  ],
  turndownLoad: 65,
  seasonalFactors: [
    {
      id: "SEN-02",
      scenario: "Peak Wet-Season",
      feedMoisture: 72,
      evapFactor: 1.22,
      thermalFactor: 1.22,
      electricalFactor: 1.15,
      productFactor: 1.01,
    },
    {
      id: "SEN-03",
      scenario: "Turn-Down Minimum",
      feedMoisture: 65,
      evapFactor: 0.6,
      thermalFactor: 0.62,
      electricalFactor: 0.75,
      productFactor: 0.68,
    },
  ],
}

export const sampleMebSummary: JsonObject = {
  sizingNotes:
    "Size every machine on the peak wet-season case of 1,150 kg/hr. The dryer must evaporate 244.7 kg/hr of water. Its heat duty includes 10% loss to the surroundings.",
}

const rowsOf = z.array(z.record(z.string(), z.json()))

// The gari line (IGA-2026-017) uses the same sample numbers, with gari as the
// product and "500-DRY: Gari Roaster" as the dryer.
export const gariDesignBasis: JsonObject = {
  ...sampleDesignBasis,
  unitOperations: rowsOf
    .parse(sampleDesignBasis.unitOperations)
    .map((unit, index) =>
      index === 4
        ? {
            ...unit,
            name: "500-DRY: Gari Roaster",
            function: "Roast and evaporate 200.6 kg/hr water to 12.0% WB gari",
          }
        : unit
    ),
}

export const gariMassBalance: JsonObject = {
  ...sampleMassBalance,
  streams: rowsOf.parse(sampleMassBalance.streams).map((stream, index) =>
    index === 6
      ? {
          ...stream,
          name: "Finished Dry Gari Product",
          notes: "Target 12.0% WB gari product",
        }
      : stream
  ),
}

export const gariMebSummary: JsonObject = {
  sizingNotes:
    "Size every machine on the peak wet-season case of 1,150 kg/hr. The gari roaster must evaporate 244.7 kg/hr of water. Its heat duty includes 10% loss to the surroundings.",
}

// All four P3 screens ready for fillScreens, for either the flour line or the gari line.
export function linePhaseRecords(
  by: SeedPerson,
  variant: "flour" | "gari" = "flour"
) {
  const isGari = variant === "gari"

  return [
    {
      by,
      toolId: DESIGN_BASIS,
      values: isGari ? gariDesignBasis : sampleDesignBasis,
      drawings: [{ field: "flowDiagram", picture: "flour-line-flow" }],
    },
    {
      by,
      toolId: MASS_BALANCE,
      values: isGari ? gariMassBalance : sampleMassBalance,
    },
    {
      by,
      toolId: ENERGY_BALANCE,
      values: sampleEnergyBalance,
    },
    {
      by,
      toolId: MEB_SUMMARY,
      values: isGari ? gariMebSummary : sampleMebSummary,
    },
  ]
}
