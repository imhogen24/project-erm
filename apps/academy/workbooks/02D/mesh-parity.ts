import { defineTool } from "@imhogen/engine/tools/define-tool"

import { MATH_GROUPS, MESH_PARITY } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { meshStudyTable, parityTable } from "./mesh-tables"

const ofMesh = { section: "Mesh study totals" }

const ofParity = { section: "Parity totals" }

// P4.2: mesh convergence across medium and fine meshes, and parity between the
// third phase's hand calculations and the FEA results. The calculations table of
// 02C-P5a.3-4 is inherited hidden so it follows drafts live and freezes on submit.
// All deltas, variances, totals and extra rules are in lib/mesh-parity.ts.
export const meshParity = defineTool({
  id: MESH_PARITY,
  name: "Mesh & Parity",
  workbook: "02D",
  tier: "both",
  fields: [
    {
      key: "calculations",
      label: "Calculations",
      type: "table",
      inherited: { tool: MATH_GROUPS, field: "calculations" },
      hidden: true,
      columns: [{ key: "id", label: "Model ID", type: "text" }],
    },
    meshStudyTable,
    lastNumber("lastMesh"),
    { ...totalInWords("meshesConverged", "Meshes converged"), ...ofMesh },
    { ...totalInWords("largestDelta", "Largest delta"), ...ofMesh },
    { ...totalInWords("meshLimit", "Limit"), ...ofMesh },
    parityTable,
    lastNumber("lastParity"),
    { ...totalInWords("parityPassed", "Parity passed"), ...ofParity },
    { ...totalInWords("largestVariance", "Largest variance"), ...ofParity },
    { ...totalInWords("parityLimit", "Limit"), ...ofParity },
    {
      key: "meshCanvas",
      label: "Mesh density and boundary conditions",
      type: "drawing",
      required: true,
    },
  ],
})
