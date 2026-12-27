import { defineTool } from "@imhogen/engine/tools/define-tool"

import { ENERGY_BALANCE } from "@/lib/tool-id"

import { totalInWords } from "../totals"
import {
  energyBalancesTable,
  seasonalCasesTable,
  seasonalFactorsTable,
} from "./energy-tables"

// P3.3: electrical and thermal energy balance for every unit operation of P3.1,
// plus seasonal feedstock sensitivity and equipment sizing margin.
export const energyBalance = defineTool({
  id: ENERGY_BALANCE,
  name: "Energy & Sensitivity",
  workbook: "03C",
  tier: "both",
  fields: [
    energyBalancesTable,
    totalInWords("electricityIn", "Electricity in"),
    totalInWords("heatIn", "Heat in"),
    totalInWords("totalEnergyIn", "Total energy in"),
    totalInWords("usefulDutyTotal", "Useful duty"),
    totalInWords("lossesTotal", "Losses"),
    totalInWords("plantEnergyError", "Plant energy error"),
    totalInWords("unitsClosed", "Units closed"),
    totalInWords("leastEvapHeat", "Least heat to evaporate the water"),
    {
      key: "turndownLoad",
      label: "Turn-down load (% of nominal feed)",
      type: "number",
      required: true,
      section: "Seasonal sensitivity",
    },
    seasonalFactorsTable,
    seasonalCasesTable,
  ],
})
