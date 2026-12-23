import { defineTool } from "@imhogen/engine/tools/define-tool"

// P5b.2, Part Definitive Specification, Workbook 5 Tier 1. It opens once
// P5b.1 locks. The Assigned Engineer writes a definitive specification for
// each part: material, treatment, strength analysis, assembly state, CAD
// details, manufacturing/tolerance notes, a part sketch, and failure modes.
// The HE writes the Review Notes and approves it, which locks it, or sends it
// back.
export const p5b2 = defineTool({
  id: "P5b.2",
  name: "Part Definitive Specification",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewNotes"],
  fields: [
    {
      key: "parts",
      label: "Parts",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      layout: "blocks",
      rowName: { column: "cadFileName", fallback: "Part" },
      section: "P5.3 — Part Definitive Constructional Structure",
      columns: [
        { key: "material", label: "Material", type: "text", required: true },
        {
          key: "materialTreatment",
          label: "Material Treatment",
          type: "longText",
          required: true,
        },
        {
          key: "strengthAnalysisRef",
          label: "Strength Analysis Ref.",
          type: "text",
          required: true,
        },
        {
          key: "stateOfAssembly",
          label: "State of Assembly",
          type: "longText",
          required: true,
        },
        {
          key: "cadFileName",
          label: "CAD File Name",
          type: "text",
          required: true,
        },
        { key: "cadProjectName", label: "CAD Project Name", type: "text" },
        {
          key: "manufacturingNotes",
          label: "Manufacturing Notes",
          type: "longText",
          required: true,
        },
        {
          key: "toleranceNotes",
          label: "Tolerance Notes",
          type: "longText",
        },
        {
          key: "partSketch",
          label: "Part Sketch",
          type: "drawing",
          required: true,
        },
        {
          key: "failureModes",
          label: "Failure Modes",
          type: "list",
          required: true,
          labels: "numbers",
          itemName: "failure mode",
          fields: [
            {
              key: "failureMode",
              label: "Failure Modes",
              type: "text",
              required: true,
            },
          ],
        },
      ],
    },
    {
      key: "reviewNotes",
      label: "Review Notes",
      type: "longText",
      required: false,
    },
  ],
})
