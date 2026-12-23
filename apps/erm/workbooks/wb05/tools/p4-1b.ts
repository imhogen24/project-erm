import { defineTool } from "@imhogen/engine/tools/define-tool"

import { morphologicalMatrixFields } from "./p4-1a"

// The morphological matrix of the evoked functions, the second P4 tool of
// Workbook 5, on Tier 1 only, opened once P4.1a locks. It starts on one row
// per evoked function of the project's locked P3b.2, in EFID order, with its
// name, the first word in bold (server/design/evoked-morphological-matrix.ts);
// those rows stay and are the only ones. For each evoked function the AE lists
// the ways it could be achieved, its principles and organs: options labelled
// 1A, 1B and on, each with a name and a picture drawn or uploaded on a canvas.
// The HE writes the Review Comments and approves it, which locks it, or sends
// it back.
export const p41b = defineTool({
  id: "P4.1b",
  name: "Morphological Matrix (Evoked Fxns)",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: morphologicalMatrixFields(
    "EFID",
    "Morphological Matrix for Evoked Functions"
  ),
})
