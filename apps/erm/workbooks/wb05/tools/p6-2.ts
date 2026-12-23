import { defineTool } from "@imhogen/engine/tools/define-tool"

// P6.2, Assembly Hierarchy Tree, Workbook 5 Tier 1. It opens once P6.1
// locks. The Assigned Engineer lays out the product assembly tree one branch
// per row. The HE writes the Review Notes and approves it, which locks it, or
// sends it back.
export const p62 = defineTool({
  id: "P6.2",
  name: "Assembly Hierarchy Tree",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewNotes"],
  fields: [
    {
      key: "tree",
      label: "Assembly Hierarchy Tree",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      rowName: { column: "sn", fallback: "SN" },
      section: "P5.3 — Part Definitive Constructional Structure",
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: true },
        {
          key: "levelZero",
          label: "LEVEL ZERO",
          type: "text",
          required: true,
        },
        {
          key: "levelOne",
          label: "LEVEL ONE",
          type: "select",
          required: true,
          options: [],
          optionsFrom: [
            {
              tool: "P6.1",
              field: "parts",
              column: "belongingSubAssembly",
              describedBy: "belongingSubAssembly",
              unique: true,
            },
            {
              tool: "P6.1",
              field: "parts",
              column: "partName",
              describedBy: "partName",
            },
          ],
        },
        {
          key: "levelTwo",
          label: "LEVEL TWO",
          type: "select",
          options: [],
          optionsFrom: [
            {
              tool: "P6.1",
              field: "parts",
              column: "belongingSubAssembly",
              describedBy: "belongingSubAssembly",
              unique: true,
            },
            {
              tool: "P6.1",
              field: "parts",
              column: "partName",
              describedBy: "partName",
            },
          ],
          dependsOn: "levelOne",
        },
        {
          key: "levelThree",
          label: "LEVEL THREE",
          type: "select",
          options: [],
          optionsFrom: [
            {
              tool: "P6.1",
              field: "parts",
              column: "belongingSubAssembly",
              describedBy: "belongingSubAssembly",
              unique: true,
            },
            {
              tool: "P6.1",
              field: "parts",
              column: "partName",
              describedBy: "partName",
            },
          ],
          dependsOn: "levelTwo",
        },
        {
          key: "levelFour",
          label: "LEVEL FOUR",
          type: "select",
          options: [],
          optionsFrom: [
            {
              tool: "P6.1",
              field: "parts",
              column: "belongingSubAssembly",
              describedBy: "belongingSubAssembly",
              unique: true,
            },
            {
              tool: "P6.1",
              field: "parts",
              column: "partName",
              describedBy: "partName",
            },
          ],
          dependsOn: "levelThree",
        },
      ],
    },
    {
      key: "revision",
      label: "Revision",
      type: "text",
    },
    {
      key: "changeNotes",
      label: "Change Notes",
      type: "longText",
    },
    {
      key: "reviewNotes",
      label: "Review Notes",
      type: "longText",
      required: false,
    },
  ],
})
