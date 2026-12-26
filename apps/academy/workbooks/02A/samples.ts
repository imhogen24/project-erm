import { defineTool } from "@imhogen/engine/tools/define-tool"

// Samples for development and tests (server/workbook-tools.ts), from the tabs
// P1.1 Design Brief of 02A and P6.1 Master BOM of 02E.

export const problemAndObjective = defineTool({
  id: "S1",
  name: "Problem and objective",
  workbook: "02A",
  tier: "both",
  fields: [
    {
      key: "problemStatement",
      label: "Problem Statement",
      type: "longText",
      required: true,
    },
    {
      key: "primaryObjective",
      label: "Primary Objective",
      type: "longText",
      required: true,
    },
    {
      key: "verificationStatus",
      label: "Verification Status",
      type: "select",
      options: ["Draft", "Needs Clarification", "Verified"],
      required: true,
    },
    { key: "systemBoundary", label: "System boundary", type: "drawing" },
    {
      key: "evidence",
      label: "Evidence",
      type: "table",
      columns: [
        {
          key: "description",
          label: "Description",
          type: "text",
          required: true,
        },
        { key: "file", label: "File", type: "fileLink" },
      ],
    },
  ],
})

export const partsAndCost = defineTool({
  id: "S2",
  name: "Parts and cost",
  workbook: "02A",
  tier: "both",
  fields: [
    {
      key: "parts",
      label: "Parts",
      type: "table",
      required: true,
      startsWithRow: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: true },
        {
          key: "name",
          label: "Part / Component Name",
          type: "text",
          required: true,
        },
        {
          key: "quantity",
          label: "Qty",
          type: "number",
          required: true,
          positive: true,
        },
        {
          key: "makeBuy",
          label: "Make/Buy",
          type: "select",
          options: ["Make", "Buy"],
          required: true,
        },
        {
          key: "unitMass",
          label: "Unit Mass (kg)",
          type: "number",
          required: true,
          positive: true,
        },
        {
          key: "unitCost",
          label: "Unit Cost (GHS)",
          type: "number",
          required: true,
          positive: true,
        },
        {
          key: "totalCost",
          label: "Total Cost (GHS)",
          type: "currency",
          systemFilled: true,
          computed: { times: "quantity", by: "unitCost" },
        },
      ],
    },
  ],
})
