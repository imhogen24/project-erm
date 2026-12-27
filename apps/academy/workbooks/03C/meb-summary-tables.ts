import type { TableField } from "@imhogen/engine/tools/define-tool"

// The tables and statuses of P3.4 as data, with no defineTool call, so lib/meb-summary.ts
// can import them without requiring the app definition to be loaded.

export const PASSED = "Passed"

export const FAILED = "Failed"

export const summaryRows = [
  {
    id: "MEB-01",
    dimension: "Design Basis Parameters Locked",
    unit: "Parameters",
    source: "P3.1",
  },
  {
    id: "MEB-02",
    dimension: "Overall Plant Mass Balance Error",
    unit: "%",
    source: "P3.2",
  },
  {
    id: "MEB-03",
    dimension: "Unit-by-Unit Max Mass Error",
    unit: "%",
    source: "P3.2",
  },
  {
    id: "MEB-04",
    dimension: "Overall Plant Energy Balance Error",
    unit: "%",
    source: "P3.3",
  },
  {
    id: "MEB-05",
    dimension: "Peak Wet-Season Sizing Feed Rate",
    unit: "kg/hr",
    source: "P3.3",
  },
  {
    id: "MEB-06",
    dimension: "Dry Product Output",
    unit: "kg/hr",
    source: "P3.2",
  },
] as const

export const mebSummaryTable: TableField = {
  key: "mebSummary",
  label: "Flowsheet & MEB executive summary",
  type: "table",
  required: false,
  readOnly: true,
  fixedRows: summaryRows.map((row) => ({ ...row })),
  columns: [
    { key: "id", label: "Metric ID", type: "text" },
    { key: "dimension", label: "Dimension", type: "text" },
    { key: "value", label: "Value", type: "text", systemFilled: true },
    { key: "unit", label: "Unit", type: "text" },
    {
      key: "target",
      label: "Target / Limit",
      type: "text",
      systemFilled: true,
    },
    { key: "source", label: "Source", type: "text" },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [PASSED, FAILED],
      systemFilled: true,
      tones: { [PASSED]: "good", [FAILED]: "bad" },
      warnsOn: [FAILED],
    },
  ],
}

export const unitParityTable: TableField = {
  key: "unitParity",
  label: "Unit operation mass input vs. output",
  type: "table",
  required: false,
  systemFilled: true,
  readOnly: true,
  columns: [
    { key: "unitOperation", label: "Unit Operation", type: "text" },
    { key: "massIn", label: "Mass In (kg/hr)", type: "number" },
    { key: "massOut", label: "Mass Out (kg/hr)", type: "number" },
    { key: "error", label: "Error (%)", type: "text" },
  ],
}
