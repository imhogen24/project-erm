import type { TableField } from "@imhogen/engine/tools/define-tool"

import { BUILD_SAFETY } from "@/lib/tool-id"

import { CLOSED, NO, OPEN, PENDING, YES } from "./lists"
import { deviationsTable, owner, safetyTable } from "./tables"
import { testsTable } from "./test-table"

// The tests above it, as they are typed.
const testsAbove = {
  field: testsTable.key,
  column: "id",
  describedBy: "metric",
}

// The change orders of P6.3 as data: what the team changed on the machine, and whether it
// tested again. The screen, its sums and rules (lib/change-orders.ts) and the checks read
// the same one. It starts empty, as a machine may need no change.
export const changeOrdersTable: TableField = {
  key: "changeOrders",
  label: "Change orders and re-tests",
  type: "table",
  required: false,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Change order" },
  columns: [
    {
      key: "id",
      label: "ECO ID",
      type: "text",
      numbered: { prefix: "ECO-P6-", digits: 2, keptIn: "lastChangeOrder" },
    },
    {
      key: "change",
      label: "Root Cause & Corrective Modification",
      type: "longText",
      required: true,
    },
    { key: "category", label: "Category", type: "text", required: true },
    {
      key: "links",
      label: "Linked Test/Dev",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        testsAbove,
        {
          tool: BUILD_SAFETY,
          field: deviationsTable.key,
          column: "id",
          describedBy: "observation",
        },
      ],
      required: true,
    },
    {
      key: "cadRevB",
      label: "CAD Rev B?",
      type: "select",
      options: [YES, NO, PENDING],
      startsAs: PENDING,
      tones: { [YES]: "good", [NO]: "bad" },
      required: true,
    },
    {
      key: "regression",
      label: "Regression Test",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        testsAbove,
        {
          tool: BUILD_SAFETY,
          field: safetyTable.key,
          column: "id",
          describedBy: "item",
        },
      ],
      required: true,
    },
    {
      key: "testedAgain",
      label: "Tested Again After the Change?",
      type: "select",
      options: [YES, NO],
      startsAs: NO,
      tones: { [YES]: "good" },
      required: true,
    },
    {
      key: "retest",
      label: "Re-Test Result",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    owner,
    {
      key: "status",
      label: "ECO Status",
      type: "select",
      options: [OPEN, CLOSED],
      startsAs: OPEN,
      tones: { [CLOSED]: "good" },
      required: true,
    },
  ],
}
