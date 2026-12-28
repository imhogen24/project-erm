import { defineTool } from "@imhogen/engine/tools/define-tool"

import { DESIGN_BASIS } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { unitOperationsTable } from "../unit-operations"
import { designBasisTable, otherParametersTable } from "./tables"

const ofBasis = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Design basis totals",
})

const ofUnits = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Unit operations totals",
})

// P3.1: the numbers a new line is designed on, its machines in order, and a drawing of
// the flow. Lock Status locks nothing: it says that the team is done with that value.
export const designBasis = defineTool({
  id: DESIGN_BASIS,
  name: "Design Basis & BFD",
  workbook: "03C",
  tier: "both",
  fields: [
    designBasisTable,
    otherParametersTable,
    lastNumber("lastParameter"),
    ofBasis("parametersLocked", "Parameters locked"),
    ofBasis("drySolidsIn", "Dry solids in"),
    unitOperationsTable,
    lastNumber("lastUnit"),
    ofUnits("unitCount", "Unit operations"),
    ofUnits("customCount", "Custom machines"),
    ofUnits("taggedCount", "Tagged on the diagram"),
    {
      key: "flowDiagram",
      label: "Block flow and process flow diagram",
      type: "drawing",
      required: true,
    },
  ],
})
