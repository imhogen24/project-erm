import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CONSTR_REQS, MATH_GROUPS } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { calculationsTable } from "./calculations-table"
import { LEAST, VERIFIED, WIP } from "./lists"

// P5a.3 and P5a.4: the assemblies of the machine, and the calculations that size them.
// A calculation has the inputs of its equation (equations.ts); its result, whether it
// passes, the totals and the rules beyond the cells' own are in lib/calculations.ts.
export const mathGroups = defineTool({
  id: MATH_GROUPS,
  name: "Math & Constr Groups",
  workbook: "02C",
  tier: "both",
  fields: [
    {
      key: "groups",
      label: "Constructional groups",
      type: "table",
      required: true,
      startsWithRow: LEAST.groups,
      leastRows: LEAST.groups,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "CG ID",
          type: "text",
          numbered: { prefix: "CG-", digits: 2, keptIn: "lastGroup" },
        },
        {
          key: "name",
          label: "Constructional Group",
          type: "text",
          required: true,
        },
        {
          key: "action",
          label: "Primary Action Function",
          type: "text",
          required: true,
        },
        {
          key: "form",
          label: "Preliminary Form & Sizing Spec",
          type: "text",
          required: true,
        },
        {
          key: "requirements",
          label: "Linked RQN",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: CONSTR_REQS,
              field: "requirements",
              column: "id",
              describedBy: "statement",
            },
          ],
          required: true,
        },
        {
          key: "models",
          label: "Math Models",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            { field: "calculations", column: "id", describedBy: "purpose" },
          ],
        },
        { key: "otherBasis", label: "Other Basis", type: "text" },
        { key: "keyMetric", label: "Key Metric", type: "text" },
        {
          key: "modelResults",
          label: "Model Results",
          type: "text",
          systemFilled: true,
          wraps: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: [VERIFIED, WIP],
          startsAs: WIP,
          required: true,
        },
      ],
    },
    lastNumber("lastGroup"),
    totalInWords("groupsVerified", "Groups verified"),
    calculationsTable,
    lastNumber("lastCalculation"),
    totalInWords("calculationsPassed", "Calculations passed"),
    totalInWords("lowestFactor", "Lowest safety factor"),
  ],
})
