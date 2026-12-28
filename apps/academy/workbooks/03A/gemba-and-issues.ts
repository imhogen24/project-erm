import { defineTool } from "@imhogen/engine/tools/define-tool"

import { GEMBA_AND_ISSUES } from "@/lib/tool-id"
import { count, growingTable, lastGiven } from "@/workbooks/process-parts"

import {
  issueColumns,
  LEAST_ISSUES,
  LEAST_OBSERVATIONS,
  observationColumns,
} from "./columns"

// P1.2: what the team saw where the work is done, and the known problems.
export const gembaAndIssues = defineTool({
  id: GEMBA_AND_ISSUES,
  name: "Gemba & Issues Log",
  workbook: "03A",
  tier: "both",
  fields: [
    growingTable(
      "observations",
      "Gemba observation, interview & records log",
      LEAST_OBSERVATIONS,
      observationColumns
    ),
    lastGiven("lastObservation"),
    growingTable(
      "issues",
      "Operating conditions & known issues register",
      LEAST_ISSUES,
      issueColumns
    ),
    lastGiven("lastIssue"),
    count("observationCount", "Observations"),
    count("deviationCount", "SOP deviations"),
    count("issueCount", "Issues"),
    count("highSeverityCount", "High-severity issues"),
    {
      key: "evidencePhotos",
      label: "Gemba floor & bottleneck evidence photos",
      type: "drawing",
      required: true,
    },
  ],
})
