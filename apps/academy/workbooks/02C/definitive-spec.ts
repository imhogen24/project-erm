import { defineTool } from "@imhogen/engine/tools/define-tool"

import { DEFINITIVE_SPEC, MATH_GROUPS } from "@/lib/tool-id"

import { lastNumber, total, totalInWords } from "../totals"
import { LEAST } from "./lists"

// P5b.1 and P5b.2: every part with its material, treatment, CAD file, tolerance and
// preliminary BOM cost, plus the definitive layout and critical fits canvas.
export const definitiveSpec = defineTool({
  id: DEFINITIVE_SPEC,
  name: "Definitive Spec",
  workbook: "02C",
  tier: "both",
  fields: [
    {
      key: "parts",
      label: "Parts",
      type: "table",
      required: true,
      startsWithRow: LEAST.parts,
      leastRows: LEAST.parts,
      confirmRemove: true,
      rowName: { column: "id", fallback: "Part" },
      columns: [
        {
          key: "id",
          label: "Part ID",
          type: "text",
          numbered: { prefix: "PRT-", digits: 2, keptIn: "lastPart" },
        },
        {
          key: "name",
          label: "Part Name",
          type: "text",
          required: true,
        },
        {
          key: "material",
          label: "Material",
          type: "text",
          required: true,
        },
        {
          key: "treatment",
          label: "Treatment",
          type: "text",
          required: true,
        },
        {
          key: "models",
          label: "Math Models",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: MATH_GROUPS,
              field: "calculations",
              column: "id",
              describedBy: "purpose",
            },
          ],
        },
        {
          key: "otherBasis",
          label: "Other Strength Basis",
          type: "text",
        },
        {
          key: "cadFileName",
          label: "CAD File Name",
          type: "text",
          required: true,
          unique: true,
        },
        {
          key: "quantity",
          label: "Qty",
          type: "number",
          required: true,
        },
        {
          key: "unitCost",
          label: "Unit Cost (GHS)",
          type: "number",
          required: true,
        },
        {
          key: "lineTotal",
          label: "Line Total (GHS)",
          type: "currency",
          systemFilled: true,
          computed: { times: "quantity", by: "unitCost", currency: "GHS" },
        },
        {
          key: "tolerance",
          label: "Tolerance Notes",
          type: "text",
          required: true,
        },
      ],
    },
    lastNumber("lastPart"),
    total("partsCount", "Parts specified"),
    total("piecesCount", "Pieces"),
    totalInWords("bomTotal", "BOM total"),
    totalInWords("budgetCap", "Budget cap"),
    {
      ...totalInWords("budgetLeft", "Left in the budget"),
      warns: { endsWith: " over" },
    },
    {
      key: "definitiveLayout",
      label: "Definitive layout and critical fits",
      type: "drawing",
      required: true,
    },
  ],
})
