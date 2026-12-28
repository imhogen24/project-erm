import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SOP_RELEASE } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { corrections, releaseTable } from "./release-tables"

const REVIEW_TOTALS = "Walkthrough totals"

// P7.3: what the operators found when they tried the instructions, and the release of
// each instruction.
export const sopRelease = defineTool({
  id: SOP_RELEASE,
  name: "SOP Review & Release",
  workbook: "03G",
  tier: "both",
  fields: [
    ...registerFields(corrections, "lastReview", REVIEW_TOTALS),
    {
      ...totalInWords("openCorrections", "Open corrections"),
      section: REVIEW_TOTALS,
    },
    releaseTable,
    { ...totalInWords("sopsIssued", "SOPs issued"), section: "Release totals" },
  ],
})
