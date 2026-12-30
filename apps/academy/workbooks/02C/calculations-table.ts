import type { TableField } from "@imhogen/engine/tools/define-tool"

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
import { FAIL, LEAST, PASS } from "./lists"

const onlyOwn = { column: "equation", is: [OWN] }

// The calculations of P5a.3-4 as pure data (no defineTool call), as the rules of the AI
// helper read them in the browser, where no app definition is loaded.
export const calculationsTable: TableField = {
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
}
