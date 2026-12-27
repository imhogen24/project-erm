import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CHARTS } from "@/lib/tool-id"
import { lastNumber } from "@/workbooks/totals"

const id = (label: string, prefix: string, keptIn: string) => ({
  key: "id",
  label,
  type: "text" as const,
  numbered: { prefix, digits: 2, keptIn },
})

// A sample for development and tests (server/workbook-tools.ts): each kind of chart
// under its table, with the numbers of 03B, 03C, 03F and 04G. The stage that builds
// 03B deletes it.
export const charts = defineTool({
  id: CHARTS,
  name: "Charts",
  workbook: "03B",
  tier: "both",
  fields: [
    {
      key: "takt",
      label: "Takt time and cycle time",
      type: "table",
      startsWithRow: true,
      columns: [
        id("WS ID", "WS-", "lastStation"),
        { key: "station", label: "Workstation", type: "text" },
        { key: "cycle", label: "Eff. Cycle (min)", type: "number" },
        { key: "takt", label: "Takt Time (min)", type: "number" },
      ],
    },
    {
      key: "taktChart",
      label: "Takt time against cycle time",
      type: "diagram",
      kind: "chart",
      from: { rows: "takt" },
      name: { column: "id" },
      series: [{ column: "cycle", as: "bars" }],
      unit: "min",
      limit: { name: "Takt Time", column: "takt", side: "atMost" },
    },
    {
      key: "balance",
      label: "Mass balance",
      type: "table",
      startsWithRow: true,
      columns: [
        { key: "unit", label: "Unit Operation", type: "text" },
        { key: "massIn", label: "Mass In (kg/hr)", type: "number" },
        { key: "massOut", label: "Mass Out (kg/hr)", type: "number" },
      ],
    },
    {
      key: "balanceChart",
      label: "Mass in against mass out",
      type: "diagram",
      kind: "chart",
      from: { rows: "balance" },
      name: { column: "unit" },
      series: [
        { column: "massIn", as: "bars" },
        { column: "massOut", as: "bars" },
      ],
      unit: "kg/hr",
    },
    {
      key: "scenarios",
      label: "Scenarios",
      type: "table",
      startsWithRow: true,
      columns: [
        id("Scen ID", "SCN-", "lastScenario"),
        { key: "setup", label: "Scenario Configuration", type: "text" },
        { key: "throughput", label: "Throughput (kg/hr)", type: "number" },
      ],
    },
    {
      key: "scenarioChart",
      label: "Throughput of each scenario",
      type: "diagram",
      kind: "chart",
      from: { rows: "scenarios" },
      name: { column: "id" },
      series: [{ column: "throughput", as: "bars" }],
      unit: "kg/hr",
      limit: { name: "Needed", number: 1000, side: "atLeast" },
    },
    { key: "highest", label: "Highest moisture (%)", type: "number" },
    {
      key: "trials",
      label: "Trials",
      type: "table",
      startsWithRow: true,
      columns: [
        id("Trial ID", "TRL-", "lastTrial"),
        { key: "scenario", label: "Operating Scenario", type: "text" },
        { key: "moisture", label: "Exit Moist (%)", type: "number" },
      ],
    },
    {
      key: "trialChart",
      label: "Exit moisture of each trial",
      type: "diagram",
      kind: "chart",
      from: { rows: "trials", limit: "highest" },
      name: { column: "id" },
      series: [{ column: "moisture", as: "line" }],
      unit: "%",
      limit: { name: "Highest moisture", side: "atMost" },
    },
    lastNumber("lastStation"),
    lastNumber("lastScenario"),
    lastNumber("lastTrial"),
  ],
})
