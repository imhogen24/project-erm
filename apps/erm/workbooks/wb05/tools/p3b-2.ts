import { defineTool } from "@imhogen/engine/tools/define-tool"

// The evoked function structure, the second tool of the P3b folder of
// Workbook 5, on Tier 1 only, opened once P3b.1 locks. An evoked function
// is one another function needs, such as "Hold Meat" for "Feed Meat". The
// table starts on one row per evoked function P3b.1 names, in FID order,
// with its name, its description as the Operators Description and its
// Linked FID (server/design/evoked-functions.ts); those rows stay, and their
// Linked FID cannot change. The LE fills in the rest and may add evoked
// functions of their own. The first word of each name, its action word,
// shows in bold. The HE writes the Review Comments and approves it, which
// locks it, or sends it back.
export const p3b2 = defineTool({
  id: "P3b.2",
  name: "Evoked Function Structure",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "evokedFunctions",
      label: "Evoked Functions",
      type: "table",
      required: true,
      startsWithRow: true,
      keptRows: { locked: ["linkedFid"] },
      section: "P3.2 — Evoked Functions and Properties",
      columns: [
        { key: "efid", label: "EFID", type: "text", numbered: true },
        {
          key: "name",
          label: "Evoked Function Name",
          type: "text",
          required: true,
          emphasis: "firstWord",
        },
        {
          key: "parameters",
          label: "Parameters",
          type: "text",
          required: true,
        },
        { key: "units", label: "Units", type: "text", required: true },
        {
          key: "quantities",
          label: "Quantities",
          type: "text",
          required: true,
        },
        {
          key: "linkedFid",
          label: "Linked FID",
          type: "select",
          required: true,
          options: [],
          optionsFrom: [
            {
              tool: "P3b.1",
              field: "functions",
              column: "fid",
              describedBy: "name",
            },
          ],
        },
        {
          key: "operators",
          label: "Operators",
          type: "text",
          required: true,
        },
        {
          key: "operatorsDescription",
          label: "Operators Description",
          type: "longText",
          required: true,
        },
        {
          key: "importantProperties",
          label: "Important Properties",
          type: "longText",
        },
      ],
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
    },
  ],
})
