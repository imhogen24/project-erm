import { defineTool } from "@imhogen/engine/tools/define-tool"

import { DES_SIMULATION } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { calibrationTable, scenarios } from "./des-tables"

const ofCalibration = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Calibration totals",
})

const ofScenarios = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Scenario totals",
})

// P6.3: the simulation against the real line, or the design of a new one, then the
// scenarios it compares. The rules are in lib/des-simulation.ts.
export const desSimulation = defineTool({
  id: DES_SIMULATION,
  name: "DES Calibration & Sim",
  workbook: "03F",
  tier: "both",
  fields: [
    calibrationTable,
    ofCalibration("largestError", "Largest error"),
    ofCalibration("calibrated", "Calibrated"),
    scenarios.field,
    {
      key: "throughputChart",
      label: "Throughput of each scenario",
      type: "diagram",
      kind: "chart",
      from: { rows: scenarios.field.key },
      name: { column: "id" },
      series: [{ column: "throughput", as: "bars" }],
      unit: "kg/hr",
      limit: { name: "Target", column: "target", side: "atLeast" },
    },
    lastNumber("lastScenario"),
    ofScenarios(scenarios.count.key, scenarios.count.label),
    ofScenarios("bestScenario", "Best scenario"),
  ],
})
