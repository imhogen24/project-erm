import { defineTool } from "@imhogen/engine/tools/define-tool"

// P4.5b, Final Organ Structure & Variants, Workbook 5 Tier 1, the last P4
// tool. It opens once P4.5a locks. One block per synthesis of the locked
// P4.3, in its order, fixed (server/design/final-organ-structure.ts): the
// synthesis's title, "Selected" on P4.3's pick, an ORGID the LE may change,
// one canvas (the P3a.3 canvas) and Notes on how the variant works. The HE
// writes the Review Comments and approves it, which locks it, or sends it
// back. The client reads it once it is locked.
export const p45b = defineTool({
  id: "P4.5b",
  name: "Final Organ Structure & Variants",
  workbook: "wb05",
  tier: 1,
  clientReadsOnceLocked: true,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "variants",
      label: "Final Organ Structure Notes",
      type: "table",
      required: true,
      keptRows: { locked: ["synthesis", "decision"], only: true },
      section:
        "P4 — Establish the TS(s)-Organ Structure - Investigate alternatives",
      columns: [
        { key: "synthesis", label: "Synthesis", type: "longText" },
        { key: "decision", label: "Decision", type: "longText" },
        { key: "orgId", label: "ORGID", type: "text", required: true },
        {
          key: "organStructure",
          label: "Organ structure canvas",
          type: "drawing",
          required: true,
        },
        { key: "notes", label: "Notes", type: "longText", required: true },
      ],
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
      required: false,
    },
  ],
})
