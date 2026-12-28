import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CRITERIA_AND_WEIGHTS } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { boundaries, criteria } from "./tables"

const CRITERIA_TOTALS = "Criteria totals"

// P4.1: what makes the comparison fair, and the points the options are compared on with
// how much each counts.
export const criteriaAndWeights = defineTool({
  id: CRITERIA_AND_WEIGHTS,
  name: "Criteria & Weights",
  workbook: "04D",
  tier: "both",
  fields: [
    ...registerFields(boundaries, "lastBoundary", "Boundary totals"),
    ...registerFields(criteria, "lastCriterion", CRITERIA_TOTALS),
    {
      ...totalInWords("totalWeight", "Total weight"),
      section: CRITERIA_TOTALS,
    },
  ],
})
