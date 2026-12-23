import { defineTool } from "@imhogen/engine/tools/define-tool"

const section =
  "P4 — Establish the TS(s)-Organ Structure - Investigate alternatives"

// The topology in principles, Workbook 5 on Tier 1 only, opened once P4.3
// locks. The AE picks the synthesis, starting on the one selected in P4.3,
// and sketches where its organs sit on one canvas, or marks the step Not
// required with a reason. The HE writes the Review Comments and approves
// it, which locks it, or sends it back.
export const p44a = defineTool({
  id: "P4.4a",
  name: "Topology in Principles",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  skippable: {
    switch: "notRequired",
    fields: ["topology"],
    reason: "reason",
  },
  fields: [
    {
      key: "tipid",
      label: "TIPID",
      type: "text",
      systemFilled: true,
      fixedValue: "TIP-1",
      section,
    },
    {
      key: "synthesis",
      label: "SYNTHESIS No",
      type: "select",
      required: true,
      options: [],
      optionsFrom: { tool: "P4.3", field: "evaluation", groups: true },
      offStart: { note: "Not the concept selected in P4.3" },
      section,
    },
    {
      key: "notRequired",
      label: "Not required",
      type: "boolean",
      section,
    },
    {
      key: "reason",
      label: "Reason",
      type: "longText",
      section,
    },
    {
      key: "topology",
      label: "Topology In Principles",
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
