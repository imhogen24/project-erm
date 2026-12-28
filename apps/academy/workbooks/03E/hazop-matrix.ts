import { defineTool } from "@imhogen/engine/tools/define-tool"

import { HAZOP_MATRIX } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { hazardsTable, riskReferenceTable } from "./hazop-tables"

// P5.3: the 5x5 risk scale, every node-by-node hazard with its safeguards, and the
// risk that is left. The sums and rules are in lib/hazop.ts.
export const hazopMatrix = defineTool({
  id: HAZOP_MATRIX,
  name: "HAZOP Risk Matrix",
  workbook: "03E",
  tier: "both",
  fields: [
    riskReferenceTable,
    hazardsTable,
    lastNumber("lastHazard"),
    totalInWords("hazardsCount", "Hazards"),
    totalInWords("initHighCritical", "High or critical at first"),
    totalInWords("resHighCritical", "High or critical left"),
    totalInWords("maxResSeverity", "Highest severity left"),
    totalInWords("notClosed", "Not closed"),
  ],
})
