import { defineTool } from "@imhogen/engine/tools/define-tool"

import { STAKEHOLDER_REVIEW } from "@/lib/tool-id"
import {
  FAILED,
  PASSED,
  count,
  growingTable,
  lastGiven,
} from "@/workbooks/process-parts"

import { correctionColumns, LEAST_CORRECTIONS } from "./columns"

// The four parts of the phase the baseline sums up. The other cells are worked out in
// lib/process-review.ts.
const baselineRows = [
  { dimension: "Boundary & SIPOC", source: "P1.1", owner: "PL / DE" },
  { dimension: "Gemba & Issues", source: "P1.2", owner: "DE" },
  { dimension: "VSM & Cycle Efficiency", source: "P1.3", owner: "DE / AN" },
  { dimension: "Walkthrough Revisions", source: "P1.4", owner: "PL" },
]

// P1.4: what the people who work there said of the map, what the team did about it,
// and the whole phase in four lines.
export const stakeholderReview = defineTool({
  id: STAKEHOLDER_REVIEW,
  name: "Stakeholder Review",
  workbook: "03A",
  tier: "both",
  fields: [
    growingTable(
      "corrections",
      "Stakeholder walkthrough & corrections log",
      LEAST_CORRECTIONS,
      correctionColumns
    ),
    lastGiven("lastCorrection"),
    count("correctionCount", "Corrections"),
    count("closedCount", "Closed"),
    count("openCount", "Open"),
    {
      key: "baseline",
      label: "Current-state baseline",
      type: "table",
      readOnly: true,
      fixedRows: baselineRows,
      columns: [
        { key: "dimension", label: "Baseline Dimension", type: "text" },
        {
          key: "outcome",
          label: "Outcome",
          type: "longText",
          systemFilled: true,
        },
        {
          key: "target",
          label: "Target / Benchmark",
          type: "longText",
          systemFilled: true,
        },
        { key: "source", label: "Source", type: "text" },
        { key: "owner", label: "Owner", type: "text" },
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
    },
  ],
})
