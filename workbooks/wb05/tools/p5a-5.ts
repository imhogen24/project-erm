import { defineTool } from "@/server/tools/define-tool"

const references = "References"

// P5a.5, Preliminary Constructional Layout, Workbook 5 Tier 1. It opens once
// P5a.4 locks. The Assigned Engineer draws a preliminary layout for each
// constructional group, showing its parts and main dimensions, one canvas per
// group. The HE writes the Review Notes and approves it, which locks it, or
// sends it back.
export const p5a5 = defineTool({
  id: "P5a.5",
  name: "Preliminary Constructional Layout",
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
          label: "Constructional Group(s)",
          type: "text",
          required: true,
        },
        {
          key: "preliminaryLayout",
          label: "Preliminary Layout with Dimensions and Parts",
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
