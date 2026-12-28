import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CAPACITY_BASIS, TAKT_AND_TOC } from "@/lib/tool-id"
import { count, lastGiven } from "@/workbooks/process-parts"

import { findingsTable, taktColumns } from "./toc-columns"

// P2.3: compares each station's effective cycle with the takt time, draws the chart,
// and separates the true TOC bottleneck from downstream symptoms.
export const taktAndToc = defineTool({
  id: TAKT_AND_TOC,
  name: "Takt vs Cycle & TOC",
  workbook: "03B",
  tier: "both",
  fields: [
    {
      key: "takt",
      label: "Takt time vs. effective cycle time",
      type: "table",
      required: true,
      rowsFrom: { tool: CAPACITY_BASIS, field: "stations", keyedBy: "id" },
      columns: taktColumns,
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
    findingsTable,
    lastGiven("lastFinding"),
    count("primaryBottleneck", "Primary bottleneck"),
    count("findingsVerified", "Findings verified"),
    count("potentialGain", "Potential gain"),
    {
      key: "evidenceCanvas",
      label: "Visual evidence",
      type: "drawing",
      required: true,
    },
  ],
})
