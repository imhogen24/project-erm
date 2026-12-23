import { defineTool } from "@imhogen/engine/tools/define-tool"

// P5a.3, Constructional Concept & Math Models, Workbook 5 Tier 1. It opens
// once P5a.2 locks. The Assigned Engineer sketches the ways the product
// could be laid out physically: each layout is a variant, numbered by the
// app V1, V2, ..., with a title, the mathematical model that sizes it and
// a canvas. The table starts with one empty variant V1, and the AE can add
// or remove rows. The HE writes the Review Notes and approves it, which
// locks it, or sends it back.
export const p5a3 = defineTool({
  id: "P5a.3",
  name: "Constructional Concept & Math Models",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewNotes"],
  fields: [
    {
      key: "variants",
      label: "Variants",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      section:
        "P5.2 — Establish rough constructional structure as preliminary layout",
      columns: [
        {
          key: "variant",
          label: "Variants",
          type: "text",
          numbered: { prefix: "V", digits: 1 },
        },
        {
          key: "variantTitle",
          label: "Variant Title",
          type: "text",
          required: true,
        },
        {
          key: "mathematicalModel",
          label: "Mathematical Model",
          type: "longText",
          required: true,
        },
        {
          key: "layoutCanvas",
          label: "Layout canvas",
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
