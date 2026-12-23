import { defineTool } from "@imhogen/engine/tools/define-tool"
import type { Field } from "@imhogen/engine/tools/define-tool"

// The morphological matrix tables share the same shape: one kept row per
// source item (in source order), its name shown with the first word in bold,
// and a growing list of option cards (labelled after the row's number) with a
// name and a picture canvas, plus remarks and the HE's review comments.
export function morphologicalMatrixFields(
  idLabel: string,
  matrixLabel: string
): Field[] {
  return [
    {
      key: "matrix",
      label: matrixLabel,
      type: "table",
      required: true,
      keptRows: { locked: ["name"], only: true },
      section:
        "P4 — Establish the TS(s)-Organ Structure - Investigate alternatives",
      columns: [
        { key: "fid", label: idLabel, type: "text", numbered: true },
        {
          key: "name",
          label: "Function",
          type: "text",
          emphasis: "firstWord",
        },
        {
          key: "options",
          label: "Principles and Organs",
          type: "list",
          required: true,
          labels: "letters",
          labelAfter: "fid",
          itemName: "option",
          fields: [
            { key: "name", label: "Name", type: "text", required: true },
            { key: "picture", label: "Picture", type: "drawing" },
          ],
        },
        { key: "remarks", label: "Remarks", type: "longText" },
      ],
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
      required: false,
    },
  ]
}

// The morphological matrix of the main functions, the first P4 tool of
// Workbook 5, on Tier 1 only, opened once P3b.3 locks. It starts on one row
// per function of the project's locked P3b.1, in FID order, with its name,
// the first word in bold (server/design/morphological-matrix.ts); those rows
// stay and are the only ones. For each function the AE lists the ways it
// could be achieved, its principles and organs: options labelled 2A, 2B and
// on, each with a name and a picture drawn or uploaded on a canvas. The HE
// writes the Review Comments and approves it, which locks it, or sends it
// back.
export const p41a = defineTool({
  id: "P4.1a",
  name: "Morphological Matrix (Main Fxns)",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: morphologicalMatrixFields("FID", "Morphological Matrix"),
})
