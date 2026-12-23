import { defineTool } from "@imhogen/engine/tools/define-tool"

// P4.2b, the concept synthesis of the evoked functions, Workbook 5 Tier 1.
// It opens once P4.2a locks and completes P4.2a's concepts. It starts on one
// row per evoked function of the project's locked P3b.2, in EFID order, with
// its name, and one column per concept of the locked P4.2a, with the same
// letters (server/design/concept-synthesis.ts); neither rows nor concepts
// can be added or removed. For each evoked function and concept the AE picks
// one of that function's P4.1b principles/organs and gets a drawing canvas
// that starts as a copy of the picked option's P4.1b picture (editable for
// this concept only). The HE writes the Review Comments and approves it,
// which locks it, or sends it back.
export const p42b = defineTool({
  id: "P4.2b",
  name: "Concept Synthesis (Evoked Fxns)",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "synthesis",
      label: "Selected Function Principles or Organs for Evoked Synthesis",
      type: "conceptGrid",
      required: true,
      rowLabel: "EFID",
      nameLabel: "Evoked Function",
      keptRows: { locked: ["name"], only: true },
      conceptName: "concept",
      conceptsFrom: { tool: "P4.2a", field: "synthesis" },
      optionsFrom: {
        tool: "P4.1b",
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
