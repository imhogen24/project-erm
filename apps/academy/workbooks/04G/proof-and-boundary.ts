import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PROOF_AND_BOUNDARY } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { boundaries, criteria } from "./proof-tables"

const BOUNDARY_TOTALS = "Boundary totals"

// P7.1: what the rig must prove, what it leaves out, and the numbers that count as
// success. The trials are judged by those numbers.
export const proofAndBoundary = defineTool({
  id: PROOF_AND_BOUNDARY,
  name: "Proof & Boundary",
  workbook: "04G",
  tier: "both",
  fields: [
    ...registerFields(boundaries, "lastBoundary", BOUNDARY_TOTALS),
    {
      ...totalInWords("creepFlags", "Creep flags"),
      section: BOUNDARY_TOTALS,
    },
    ...registerFields(criteria, "lastCriterion", "Criteria totals"),
  ],
})
