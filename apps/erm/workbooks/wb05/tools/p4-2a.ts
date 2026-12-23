import { defineTool } from "@imhogen/engine/tools/define-tool"

// P4.2a, the concept synthesis of the main functions, Workbook 5 Tier 1.
// It opens once P4.1b locks. It starts on one row per function of the
// project's locked P3b.1, in FID order, with its name (server/design/
// concept-synthesis.ts); those rows stay and are the only ones. The AE adds
// concepts (A, B, C...), and for each function picks one of that function's
// P4.1a principles/organs and gets a drawing canvas that starts as a copy of
// the picked option's P4.1a picture (editable for this concept only). The HE
// writes the Review Comments and approves it, which locks it, or sends it
// back.
export const p42a = defineTool({
  id: "P4.2a",
  name: "Concept Synthesis (Main Fxns)",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "synthesis",
      label: "Concept Synthesis (Main Functions)",
      type: "conceptGrid",
      required: true,
      rowLabel: "FID",
      nameLabel: "Function",
      keptRows: { locked: ["name"], only: true },
      conceptName: "concept",
      optionsFrom: {
        tool: "P4.1a",
        field: "matrix",
        optionsKey: "options",
        nameKey: "name",
        pictureKey: "picture",
      },
      remarks: { key: "remarks", label: "Remarks" },
      section:
        "P4 — Establish the TS(s)-Organ Structure - Investigate alternatives",
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
      required: false,
    },
  ],
})
