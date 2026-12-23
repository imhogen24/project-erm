import { defineTool } from "@imhogen/engine/tools/define-tool"

// P6.1, CAD Part List & Master BOM, Workbook 5 Tier 1. It opens once P5b.2
// locks. The Assigned Engineer lists every part with its sub-assembly and
// level. The HE writes the Review Notes and approves it, which locks it, or
// sends it back.
export const p61 = defineTool({
  id: "P6.1",
  name: "CAD Part List & Master BOM",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewNotes"],
  fields: [
    {
      key: "parts",
      label: "Parts",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      rowName: { column: "sn", fallback: "SN" },
      section: "P5.3 — Part Definitive Constructional Structure",
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: true },
        {
          key: "partName",
          label: "PART NAME",
          type: "text",
          required: true,
        },
        {
          key: "belongingSubAssembly",
          label: "BELONGING SUB-ASSEMBLY",
          type: "select",
          required: true,
          options: [],
          optionsFrom: {
            tool: "P5b.1",
            field: "groups",
            column: "constructionalGroup",
          },
        },
        {
          key: "subAssemblyLevel",
          label: "SUB-ASSEMBLY LEVEL",
          type: "select",
          required: true,
          options: ["Level 0", "Level 1", "Level 2", "Level 3", "Level 4"],
        },
        { key: "revision", label: "Revision", type: "text" },
        { key: "comments", label: "Comments", type: "text" },
      ],
    },
    {
      key: "reviewNotes",
      label: "Review Notes",
      type: "longText",
      required: false,
    },
  ],
})
