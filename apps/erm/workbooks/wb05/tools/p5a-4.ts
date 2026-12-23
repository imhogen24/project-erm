import { defineTool } from "@imhogen/engine/tools/define-tool"

const references = "References"

// P5a.4, Elaborate Constructional Structure, Workbook 5 Tier 1. It opens
// once P5a.3 locks. The Assigned Engineer works through each constructional
// group and gives it the dimensions it serves and a concept sketch: one block
// per group (started from P5a.1), each with a growing list of numbered
// dimension rows and a canvas. The HE writes the Review Notes and approves
// it, which locks it, or sends it back.
export const p5a4 = defineTool({
  id: "P5a.4",
  name: "Elaborate Constructional Structure",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewNotes"],
  fields: [
    {
      key: "p5a2RequirementReference",
      label: "Requirement Reference",
      type: "pdfPreview",
      source: { tool: "P5a.2" },
      section: references,
      showInPdf: false,
    },
    {
      key: "p5a3MathematicalModelRef",
      label: "Mathematical Model Ref",
      type: "pdfPreview",
      source: { tool: "P5a.3" },
      section: references,
      showInPdf: false,
    },
    {
      key: "groups",
      label: "Constructional groups",
      type: "table",
      required: true,
      confirmRemove: true,
      section:
        "P5.3 — Establish rough form for each constructional design group",
      columns: [
        {
          key: "constructionalGroup",
          label: "Constructional Group",
          type: "text",
          required: true,
        },
        {
          key: "dimensions",
          label: "Dimensions",
          type: "list",
          required: true,
          labels: "numbers",
          itemName: "dimension",
          confirmRemove: true,
          fields: [
            {
              key: "dimension",
              label: "Dimension",
              type: "text",
              required: true,
            },
            {
              key: "functions",
              label: "Functions",
              type: "text",
              required: true,
            },
          ],
        },
        {
          key: "constructionGroupConcept",
          label: "Construction group concept",
          type: "drawing",
          required: true,
        },
      ],
    },
    {
      key: "reviewNotes",
      label: "Review Notes",
      type: "longText",
    },
  ],
})
