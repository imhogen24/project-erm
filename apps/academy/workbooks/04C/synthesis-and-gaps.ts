import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SYNTHESIS_AND_GAPS } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { gaps, themes } from "./synthesis-tables"

const SYNTHESIS_TOTALS = "Synthesis totals"

// P3.4: what the evidence says together, and the knowledge gaps routed to later phases.
export const synthesisAndGaps = defineTool({
  id: SYNTHESIS_AND_GAPS,
  name: "Synthesis & Gaps",
  workbook: "04C",
  tier: "both",
  fields: [
    ...registerFields(themes, "lastTheme", SYNTHESIS_TOTALS),
    {
      ...totalInWords("uncitedClaims", "Uncited claims"),
      section: SYNTHESIS_TOTALS,
    },
    ...registerFields(gaps, "lastGap", "Gap routing totals"),
  ],
})
