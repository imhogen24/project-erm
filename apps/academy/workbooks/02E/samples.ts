import { defineTool } from "@imhogen/engine/tools/define-tool"

// A sample for development and tests (server/workbook-tools.ts), from the tab
// P6.1 Master BOM of 02E, whose real parts list replaces it. It is the only
// sample that takes files, and the budget cap and the mass limit are checked on it
// (gate.ts).

export const partsAndCost = defineTool({
  id: "S2",
  name: "Parts and cost",
  workbook: "02E",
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
