import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CONSTR_REQS, MATH_GROUPS } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import {
  checks,
  equationNames,
  inputCells,
  limitLabels,
  limitNames,
  OWN,
  ownCells,
  withLimit,
} from "./equations"
import { FAIL, LEAST, PASS, VERIFIED, WIP } from "./lists"

const onlyOwn = { column: "equation", is: [OWN] }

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
    {
      key: "calculations",
      label: "Calculations",
      type: "table",
      layout: "cards",
      required: true,
      startsWithRow: LEAST.calculations,
      leastRows: LEAST.calculations,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Model ID",
          type: "text",
          numbered: { prefix: "MM-", digits: 1, keptIn: "lastCalculation" },
        },
        {
          key: "purpose",
          label: "Engineering Purpose",
          type: "text",
          required: true,
        },
        {
          key: "equation",
          label: "Governing Equation",
          type: "select",
          options: equationNames,
          required: true,
        },
        ...inputCells.map(({ key, label, usedBy }) => ({
          key,
          label,
          type: "number" as const,
          usedWhen: { column: "equation", is: usedBy },
        })),
        {
          key: ownCells.equation,
          label: "Equation",
          type: "longText",
          usedWhen: onlyOwn,
        },
        // Not "Result", which is what the app says of every calculation.
        {
          key: ownCells.result,
          label: "Calculated Result",
          type: "number",
          usedWhen: onlyOwn,
        },
        {
          key: ownCells.unit,
          label: "Unit",
          type: "text",
          usedWhen: onlyOwn,
        },
        {
          key: ownCells.check,
          label: "Check",
          type: "select",
          options: [...checks],
          usedWhen: onlyOwn,
        },
        {
          key: "limit",
          label: "Limit",
          type: "number",
          usedWhen: { column: "equation", is: withLimit },
          labelWhen: [
            { column: ownCells.check, is: limitNames },
            { column: "equation", is: limitLabels },
          ],
        },
        {
          key: "result",
          label: "Result",
          type: "text",
          systemFilled: true,
          wraps: true,
        },
        {
          key: "ratio",
          label: "Safety Factor / Ratio",
          type: "text",
          systemFilled: true,
          wraps: true,
        },
        {
          key: "pass",
          label: "Pass?",
          type: "select",
          options: [PASS, FAIL],
          systemFilled: true,
          wraps: true,
          tones: { [PASS]: "good", [FAIL]: "bad" },
          warnsOn: [FAIL],
        },
      ],
    },
    lastNumber("lastCalculation"),
    totalInWords("calculationsPassed", "Calculations passed"),
    totalInWords("lowestFactor", "Lowest safety factor"),
  ],
})
