import { defineTool } from "@imhogen/engine/tools/define-tool"

import { VV_CHARTER } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { loadCasesTable, materialsTable } from "./tables"

const ofMaterials = { section: "Material totals" }

const ofCases = { section: "Load case totals" }

// P4.1: the materials the simulation is run with, and each load case with how its part
// is held. Allowable, the totals and what is wrong beyond the cells' own rules are in
// lib/simulation.ts.
export const vvCharter = defineTool({
  id: VV_CHARTER,
  name: "V&V Charter & BCs",
  workbook: "02D",
  tier: "both",
  fields: [
    {
      key: "solver",
      label: "CAE Solver Stack",
      type: "text",
      required: true,
    },
    materialsTable,
    lastNumber("lastMaterial"),
    { ...totalInWords("materialsLocked", "Materials locked"), ...ofMaterials },
    { ...totalInWords("lowestYield", "Lowest yield"), ...ofMaterials },
    {
      ...totalInWords("lowestTarget", "Lowest target factor"),
      ...ofMaterials,
    },
    loadCasesTable,
    lastNumber("lastCase"),
    { ...totalInWords("casesDeFeatured", "De-featured"), ...ofCases },
    { ...totalInWords("casesLocked", "BCs locked"), ...ofCases },
  ],
})
