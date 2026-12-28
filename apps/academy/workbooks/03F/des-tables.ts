import type { TableField } from "@imhogen/engine/tools/define-tool"

import {
  keptId,
  NO,
  register,
  resultOf,
  text,
  YES,
} from "../settled-tables"
import { NOTHING, PASS, positiveNumber, shortResult } from "./space-tables"

// The tables of P6.3 DES Calibration & Sim as data, which the screen, its rules and the
// checks read (lib/des-simulation.ts).

export const LEAST_SCENARIOS = 4

export const LEAST_ON_TARGET = 2

export const RECALIBRATE = "Recalibrate"

// What the model is compared on, one fixed row each.
export const CALIBRATIONS = [
  { id: "CAL-01", metric: "Effective Line Throughput", unit: "kg/hr" },
  { id: "CAL-02", metric: "Bottleneck Station Cycle", unit: "min/batch" },
  { id: "CAL-03", metric: "Average WIP Buffer Queue", unit: "batches" },
  { id: "CAL-04", metric: "End-to-End Lead Time", unit: "min" },
] as const

export type CalibrationId = (typeof CALIBRATIONS)[number]["id"]

export const calibrationTable: TableField = {
  key: "calibration",
  label: "Baseline DES calibration & validation",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: CALIBRATIONS.map((row) => ({ ...row })),
  columns: [
    { key: "id", label: "Calib ID", type: "text" },
    { key: "metric", label: "Calibration Metric", type: "text" },
    { key: "unit", label: "Unit", type: "text" },
    shortResult("approved", "Approved Figure"),
    positiveNumber("baseline", "Baseline / Observed"),
    text("source", "Source of the Baseline"),
    // 0 or more, which lib/des-simulation.ts holds it to.
    {
      key: "simulated",
      label: "DES Simulated",
      type: "number",
      required: true,
    },
    shortResult("error", "Error (%)"),
    shortResult("limit", "Limit (%)"),
    {
      ...resultOf("result", "Calibration", {
        [NOTHING]: null,
        [PASS]: "good",
        [RECALIBRATE]: "bad",
      }),
      warnsOn: [RECALIBRATE],
    },
  ],
}

export const CALIBRATION = calibrationTable.key

export const scenarios = register({
  key: "scenarios",
  label: "DES scenarios & sensitivity analysis",
  least: LEAST_SCENARIOS,
  plural: "scenarios",
  settledWhen: {},
  count: { key: "scenariosOnTarget", label: "Scenarios that meet the target" },
  columns: [
    keptId("Scen ID", "SCN-", "lastScenario"),
    text("configuration", "Scenario Configuration"),
    positiveNumber("throughput", "Throughput (kg/hr)"),
    {
      key: "utilization",
      label: "Bottleneck Util (%)",
      type: "percentage",
      required: true,
    },
    positiveNumber("leadTime", "Lead Time (min)"),
    shortResult("gain", "Gain vs Base (%)"),
    // A number, as the chart takes its limit from it.
    {
      key: "target",
      label: "Target (kg/hr)",
      type: "number",
      systemFilled: true,
    },
    // No has no tone: a baseline that misses the target is normal.
    resultOf("meetsTarget", "Meets Target?", {
      [NOTHING]: null,
      [YES]: "good",
      [NO]: null,
    }),
    text("recommendation", "Recommendation"),
  ],
})

export const SCENARIOS = scenarios.field.key
