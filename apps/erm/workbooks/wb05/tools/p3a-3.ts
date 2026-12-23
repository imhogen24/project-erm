import { defineTool } from "@imhogen/engine/tools/define-tool"

// The technical process diagram, the third concept tool of Workbook 5, on
// Tier 1 only, opened once P3a.2 locks. The LE draws the technical process
// by hand on one canvas, and may upload pictures into it, such as a photo of
// a paper sketch, and draw over them. The HE writes the Review Comments and
// approves it, which locks it, or sends it back.
export const p3a3 = defineTool({
  id: "P3a.3",
  name: "Technical Process Diagram",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "diagram",
      label: "Technical Process Diagram",
      type: "drawing",
      required: true,
      section: "P3.1.1 — Insert or Sketch Technical Process",
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
    },
  ],
})
