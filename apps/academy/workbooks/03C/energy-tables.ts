import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { DESIGN_BASIS } from "@/lib/tool-id"

import { CLOSED, UNBALANCED } from "./mass-balance-tables"
import { unitOperationsTable } from "../unit-operations"

// The tables of P3.3 as data. The screen, the live calculations and the checks
// (lib/energy-balance.ts) all read from these so nothing here needs the server.

export const PEAK_CASE_ID = "SEN-02"

export const TURNDOWN_CASE_ID = "SEN-03"

export const seasonalFactorRows = [
  { id: PEAK_CASE_ID, scenario: "Peak Wet-Season" },
  { id: TURNDOWN_CASE_ID, scenario: "Turn-Down Minimum" },
] as const

export type SeasonalFactorRowId = (typeof seasonalFactorRows)[number]["id"]

const requiredNumber = (key: string, label: string): Column => ({
  key,
  label,
  type: "number",
  required: true,
})

const workedOutText = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  systemFilled: true,
  wraps: true,
  isShort: true,
})

const readOnlyText = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
})

export const energyBalancesTable: TableField = {
  key: "energyBalances",
  label: "Unit-by-unit energy balance",
  type: "table",
  required: true,
  rowsFrom: {
    tool: DESIGN_BASIS,
    field: unitOperationsTable.key,
    keyedBy: "id",
  },
  columns: [
    {
      key: "id",
      label: "Unit ID",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    {
      key: "unitOperation",
      label: "Unit Operation",
      type: "text",
      systemFilled: true,
    },
    requiredNumber("electricalIn", "Elec / Shaft In (kW)"),
    requiredNumber("thermalIn", "Thermal Heat In (kW)"),
    workedOutText("totalIn", "Total Energy In (kW)"),
    requiredNumber("usefulDuty", "Useful / Process Duty (kW)"),
    requiredNumber("loss", "Thermal / Mech Loss (kW)"),
    workedOutText("closureError", "Closure Err (%)"),
    {
      key: "energyGate",
      label: "Energy Gate",
      type: "select",
      options: [CLOSED, UNBALANCED],
      systemFilled: true,
      tones: { [CLOSED]: "good", [UNBALANCED]: "bad" },
      warnsOn: [UNBALANCED],
    },
  ],
}

export const seasonalFactorsTable: TableField = {
  key: "seasonalFactors",
  label: "Seasonal factors",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: seasonalFactorRows.map((row) => ({ ...row })),
  columns: [
    { key: "id", label: "Case ID", type: "text" },
    { key: "scenario", label: "Operating Scenario", type: "text" },
    requiredNumber("feedMoisture", "Feed Moisture (% WB)"),
    requiredNumber("evapFactor", "Evaporation Factor"),
    requiredNumber("thermalFactor", "Thermal Factor"),
    requiredNumber("electricalFactor", "Electrical Factor"),
    requiredNumber("productFactor", "Product Factor"),
  ],
}

export const seasonalCasesTable: TableField = {
  key: "seasonalCases",
  label: "Seasonal feedstock sensitivity & equipment sizing margin",
  type: "table",
  required: false,
  systemFilled: true,
  readOnly: true,
  compactReadOnly: true,
  columns: [
    readOnlyText("caseId", "Case ID"),
    readOnlyText("scenario", "Operating Scenario"),
    readOnlyText("rawFeed", "Raw Feed (kg/hr)"),
    readOnlyText("feedMoisture", "Feed Moisture (% WB)"),
    readOnlyText("evapLoad", "Evap Load (kg/hr)"),
    readOnlyText("thermalDuty", "Thermal Duty (kW)"),
    readOnlyText("elecLoad", "Elec Load (kW)"),
    readOnlyText("productOut", "Product Out (kg/hr)"),
    readOnlyText("sizingBasis", "Sizing Basis"),
  ],
}
