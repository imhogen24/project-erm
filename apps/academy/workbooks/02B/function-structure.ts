import { defineTool } from "@imhogen/engine/tools/define-tool"

import { FUNCTION_STRUCTURE, TRANSFORMATION } from "@/lib/tool-id"

import { lastNumber, total } from "../totals"
import { LEAST, MAPPED, operatorPicks } from "./fixed-rows"

const verbNoun = {
  key: "verbNoun",
  label: "Verb + Noun",
  type: "text" as const,
  systemFilled: true,
  wraps: true as const,
}

// What a person writes of an evoked function. It is mapped once all of it is there.
const evokedColumns = [
  "name",
  "parents",
  "category",
  "parameter",
  "unit",
  "target",
  "organNeed",
]

// P3b: every function of the machine, and the ones a chosen solution makes
// necessary. The team writes only which function evokes another: the other side,
// Evoked Ref, is worked out from that, with Verb + Noun and the totals, in
// lib/concept-work.ts.
export const functionStructure = defineTool({
  id: FUNCTION_STRUCTURE,
  name: "Function Structure",
  workbook: "02B",
  tier: "both",
  fields: [
    {
      key: "functions",
      label: "Main & assisting functions",
      type: "table",
      required: true,
      startsWithRow: LEAST.functions,
      leastRows: LEAST.functions,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "FID",
          type: "text",
          numbered: { prefix: "FID-", digits: 2, keptIn: "lastFunction" },
        },
        {
          key: "name",
          label: "Function Name (Verb + Noun)",
          type: "text",
          emphasis: "firstWord",
          required: true,
        },
        { key: "parameter", label: "Parameter", type: "text", required: true },
        { key: "unit", label: "Unit", type: "text", required: true },
        { key: "target", label: "Target Value", type: "text", required: true },
        {
          key: "stages",
          label: "Linked SID",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: TRANSFORMATION,
              field: "stages",
              column: "id",
              describedBy: "name",
            },
          ],
          required: true,
        },
        { key: "operators", label: "Operators", ...operatorPicks },
        {
          key: "evokedRef",
          label: "Evoked Ref",
          type: "text",
          systemFilled: true,
          wraps: true,
        },
        verbNoun,
      ],
    },
    lastNumber("lastFunction"),
    {
      key: "evokedFunctions",
      label: "Evoked functions",
      type: "table",
      required: true,
      startsWithRow: LEAST.evoked,
      leastRows: LEAST.evoked,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "EFID",
          type: "text",
          numbered: { prefix: "EFID-", digits: 2, keptIn: "lastEvoked" },
        },
        {
          key: "name",
          label: "Evoked Function (Verb + Noun)",
          type: "text",
          emphasis: "firstWord",
          required: true,
        },
        {
          key: "parents",
          label: "Parent FID",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            { field: "functions", column: "id", describedBy: "name" },
          ],
          required: true,
        },
        { key: "category", label: "Category", type: "text", required: true },
        {
          key: "parameter",
          label: "Design Parameter",
          type: "text",
          required: true,
        },
        { key: "unit", label: "Unit", type: "text", required: true },
        { key: "target", label: "Target", type: "text", required: true },
        {
          key: "organNeed",
          label: "Mitigation / Organ Need",
          type: "text",
          required: true,
        },
        verbNoun,
        {
          key: "status",
          label: "Status",
          type: "text",
          systemFilled: true,
          computed: {
            rowFilled: evokedColumns,
            says: MAPPED,
            otherwise: "Open",
          },
        },
      ],
    },
    lastNumber("lastEvoked"),
    total("functionCount", "Main functions"),
    total("evokedCount", "Evoked functions"),
    total("totalCount", "Total"),
    {
      key: "blockDiagram",
      label: "Function structure block diagram",
      type: "drawing",
      required: true,
    },
  ],
})
