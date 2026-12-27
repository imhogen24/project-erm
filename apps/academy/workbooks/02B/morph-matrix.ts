import { defineTool } from "@imhogen/engine/tools/define-tool"

import { FUNCTION_STRUCTURE, MORPH_MATRIX } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { LEAST, LEAST_OPTIONS, optionParts } from "./fixed-rows"

// P4.1: for each group of functions, how much it matters and several ways to do it.
// The sheet has four columns of options. Here each row has a list of its own, so a
// team can add a fifth. Coverage, the total weight and their rules are in
// lib/concept-work.ts.
export const morphMatrix = defineTool({
  id: MORPH_MATRIX,
  name: "Morph Matrix",
  workbook: "02B",
  tier: "both",
  fields: [
    {
      key: "matrix",
      label: "Morphological matrix",
      type: "table",
      required: true,
      startsWithRow: LEAST.matrix,
      leastRows: LEAST.matrix,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Row ID",
          type: "text",
          numbered: { prefix: "MR-", digits: 2, keptIn: "lastRow" },
        },
        {
          key: "functions",
          label: "Function ID",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: FUNCTION_STRUCTURE,
              field: "functions",
              column: "id",
              describedBy: "name",
            },
          ],
          showUnpicked: "Functions not in any row",
          required: true,
        },
        {
          key: "name",
          label: "Function (Verb + Noun)",
          type: "text",
          emphasis: "firstWord",
          required: true,
        },
        {
          key: "weight",
          label: "Weight (Wtf)",
          type: "percentage",
          required: true,
        },
        {
          key: "options",
          label: "Options",
          type: "list",
          labels: "letters",
          itemName: "option",
          confirmRemove: true,
          leastItems: LEAST_OPTIONS,
          required: true,
          fields: optionParts,
        },
        {
          key: "coverage",
          label: "Coverage",
          type: "text",
          systemFilled: true,
          wraps: true,
        },
      ],
    },
    lastNumber("lastRow"),
    totalInWords("totalWeight", "Total weight"),
  ],
})
