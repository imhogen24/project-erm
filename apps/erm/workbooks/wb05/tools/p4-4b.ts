import { defineTool } from "@imhogen/engine/tools/define-tool"

const section =
  "P4 — Establish the TS(s)-Organ Structure - Investigate alternatives"

// The topology in iconic representation, Workbook 5 on Tier 1 only, opened
// once P4.4a locks, drawn or marked Not required. The AE redraws the
// topology of P4.4a's synthesis as icons on one canvas, with a key to their
// letters, such as "A = Slice Thickness". The HE writes the Review Comments
// and approves it, which locks it, or sends it back.
export const p44b = defineTool({
  id: "P4.4b",
  name: "Topology in Iconic Representation",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "concept",
      label: "Concept",
      type: "text",
      inherited: { tool: "P4.4a", field: "synthesis" },
      section,
    },
    {
      key: "topid",
      label: "TOPID",
      type: "text",
      systemFilled: true,
      fixedValue: "TOP-1",
      section,
    },
    {
      key: "key",
      label: "Key",
      type: "longText",
      required: true,
      placeholder: "A = Slice Thickness",
      section,
    },
    {
      key: "topology",
      label: "Topology In Iconic Representation",
      type: "drawing",
      required: true,
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
    },
  ],
})
