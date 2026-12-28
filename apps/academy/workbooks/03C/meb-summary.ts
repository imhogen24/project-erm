import { defineTool } from "@imhogen/engine/tools/define-tool"

import { MEB_SUMMARY } from "@/lib/tool-id"

import { mebSummaryTable, unitParityTable } from "./meb-summary-tables"

// P3.4: consolidated phase 3 mass and energy balance executive summary, unit
// mass parity table and chart, and sizing notes for P4.
export const mebSummary = defineTool({
  id: MEB_SUMMARY,
  name: "MEB Summary & Parity",
  workbook: "03C",
  tier: "both",
  fields: [
    mebSummaryTable,
    unitParityTable,
    {
      key: "massBalanceChart",
      label: "Mass in against mass out",
      type: "diagram",
      kind: "chart",
      from: { rows: unitParityTable.key },
      name: { column: "unitOperation" },
      series: [
        { column: "massIn", as: "bars" },
        { column: "massOut", as: "bars" },
      ],
      unit: "kg/hr",
    },
    {
      key: "sizingNotes",
      label: "Notes for equipment sizing",
      type: "longText",
      required: true,
    },
  ],
})
