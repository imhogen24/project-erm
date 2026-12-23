import { defineTool } from "@imhogen/engine/tools/define-tool"

// The TS function structure diagram, the last tool of the P3b folder of
// Workbook 5, on Tier 1 only, opened once P3b.2 locks. The LE draws the
// technical system's function structure by hand on one canvas, and may
// upload pictures into it, such as a photo of a paper sketch, and draw over
// them. The HE writes the Review Comments and approves it, which locks it,
// or sends it back.
export const p3b3 = defineTool({
  id: "P3b.3",
  name: "TS Function Structure Diagram",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "diagram",
      label: "TS Function Structure Diagram",
      type: "drawing",
      required: true,
      section: "P3.3 — Represent TS-function structures",
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
    },
  ],
})
