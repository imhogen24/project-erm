import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SAFETY_CLOSURE } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { layersTable, phaseSummaryTable } from "./hazop-tables"

// P5.4: proof that every independent safety layer was verified and synced to the
// P&IDs, and the live summary of the phase. The sums are in lib/safety-summary.ts.
export const safetyClosure = defineTool({
  id: SAFETY_CLOSURE,
  name: "Safety Closure & SIS",
  workbook: "03E",
  tier: "both",
  fields: [
    layersTable,
    lastNumber("lastLayer"),
    totalInWords("pidSyncedCount", "On the P&ID"),
    totalInWords("verifiedCount", "Verified"),
    {
      ...totalInWords(
        "uncoveredHazards",
        "High or critical hazards with no verified layer"
      ),
      type: "longText",
    },
    phaseSummaryTable,
  ],
})
