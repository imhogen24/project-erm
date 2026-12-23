import { MASTER_MODEL_DECOMPOSITION } from "@/server/drafting/model-decomposition"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const levels = [1, 2, 3, 4, 5, 6] as const

// D6.5.2, Master Model Decomposition, Workbook 6 Tier 1, in the Drafting
// folder. It opens once D6.5.2a locks. The Lead Engineer lists every
// sub-assembly and part to model in CAD, each with its place in the
// assembly tree, its part number and description for the CAD file's
// properties, and its material. It starts with one row per sub-assembly and
// part of P6.2's tree (server/drafting/model-decomposition.ts). Nobody
// approves it: the LE's submit locks it and opens D6.5.3.
export const d652 = defineTool({
  id: MASTER_MODEL_DECOMPOSITION,
  name: "Master Model Decomposition",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  fields: [
    {
      key: "items",
      label: "Master decomposition",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      rowName: { column: "itemId", fallback: "Item ID" },
      section: "1.0 Master decomposition & iProperty data feed",
      columns: [
        { key: "itemId", label: "Item ID", type: "text", numbered: true },
        {
          key: "hierarchyLevel",
          label: "Hierarchy Level",
          type: "select",
          required: true,
          options: levels.map((level) => `Level ${level}`),
        },
        {
          key: "categoryType",
          label: "Category Type",
          type: "select",
          required: true,
          options: ["Sub-Assembly", "Part"],
        },
        ...levels.map((level) => ({
          key: `level${level}`,
          label: `Level ${level}`,
          type: "text" as const,
          required: level === 1 ? true : undefined,
        })),
        {
          key: "partNumber",
          label: "Part Number (iProperty)",
          type: "text",
          required: true,
          unique: true,
        },
        {
          key: "description",
          label: "iProperty Description",
          type: "text",
          required: true,
        },
        {
          key: "material",
          label: "Material Spec",
          type: "text",
          required: true,
        },
        { key: "notes", label: "Notes", type: "longText" },
      ],
    },
  ],
})
