import { defineTool } from "@imhogen/engine/tools/define-tool"

// P4.5a, Function-Ranged Organ Structure, Workbook 5 Tier 1. It opens once
// P4.4b locks. The AE groups the functions into organs: for each organ they
// pick the functions it covers (FIDs from the locked P3b.1 and EFIDs from
// the locked P3b.2) and describe how it works. Below the list, the AE sketches
// the organ structure on one canvas for the whole tool (the P3a.3 canvas
// pattern). The HE writes the Review Comments and approves it, which locks
// it, or sends it back.
export const p45a = defineTool({
  id: "P4.5a",
  name: "Function-Ranged Organ Structure",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "organs",
      label: "Organs",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      section:
        "P4 — Establish the TS(s)-Organ Structure - Investigate alternatives",
      columns: [
        {
          key: "orgId",
          label: "ORGID",
          type: "text",
          numbered: { prefix: "ORG-", digits: 1 },
        },
        {
          key: "functionGroups",
          label: "Function ID Groups",
          type: "select",
          required: true,
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: "P3b.1",
              field: "functions",
              column: "fid",
              describedBy: "name",
              prefix: "F",
            },
            {
              tool: "P3b.2",
              field: "evokedFunctions",
              column: "efid",
              describedBy: "name",
              prefix: "EF",
            },
          ],
          showUnpicked: "Functions not in any organ",
        },
        {
          key: "description",
          label: "Description",
          type: "longText",
          required: true,
        },
      ],
    },
    {
      key: "organStructure",
      label: "Organ structure canvas",
      type: "drawing",
      required: true,
      section: "Function Ranged Organ Structure",
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
      required: false,
    },
  ],
})
