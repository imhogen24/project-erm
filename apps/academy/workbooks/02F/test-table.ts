import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { testKinds } from "@/db/project-lists"
import { NOT_RUN } from "@/lib/failed-tests"
import { MASTER_SPEC } from "@/lib/tool-id"

import { FAIL, LEAST, NO, NOT_YET, PASS, PENDING, RUN, YES } from "./lists"

// The field that locks the results while the machine is on hold.
export const POWER_LOCK = "powerLock"

// A cell with a result, which nobody types before the machine is cleared.
const locked = { lockedWhile: POWER_LOCK }

const workedOut = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  systemFilled: true,
  wraps: true,
})

// The tests of P6.3 as data. The screen, its sums and rules (lib/prototype-tests.ts) and
// the checks read the same one. Which result a row needs depends on its specification,
// on another screen, so those three cells are not marked as required.
export const testsTable: TableField = {
  key: "tests",
  label: "Functional tests against the specification",
  type: "table",
  required: true,
  startsWithRow: LEAST.tests,
  leastRows: LEAST.tests,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Test" },
  columns: [
    {
      key: "id",
      label: "Test ID",
      type: "text",
      numbered: { prefix: "TST-", digits: 2, keptIn: "lastTest" },
    },
    {
      key: "metric",
      label: "Test / Performance Metric",
      type: "text",
      required: true,
    },
    {
      key: "spec",
      label: "Ref Spec",
      type: "select",
      options: [],
      optionsFrom: [
        {
          tool: MASTER_SPEC,
          field: "specifications",
          column: "id",
          describedBy: "parameter",
        },
      ],
      storesId: true,
      showUnpicked: "Specifications in no test",
      required: true,
    },
    workedOut("target", "Target Limit"),
    {
      key: "kind",
      label: "Kind",
      type: "select",
      options: [...testKinds],
      required: true,
    },
    { key: "reference", label: "FEA / Calc Ref", type: "text" },
    {
      key: "ran",
      label: "Was It Run?",
      type: "select",
      options: [NOT_YET, RUN, NOT_RUN],
      startsAs: NOT_YET,
      required: true,
      ...locked,
    },
    { key: "measured", label: "Measured Result", type: "number", ...locked },
    { key: "resultText", label: "Result in Words", type: "text", ...locked },
    {
      key: "meets",
      label: "Meets the Target?",
      type: "select",
      options: [YES, NO],
      ...locked,
    },
    {
      key: "result",
      label: "Test Result",
      type: "select",
      options: [PASS, FAIL, NOT_RUN, PENDING],
      systemFilled: true,
      wraps: true,
      tones: { [PASS]: "good", [FAIL]: "bad", [NOT_RUN]: "bad" },
      warnsOn: [FAIL, NOT_RUN],
    },
    {
      key: "observations",
      label: "Observations",
      type: "longText",
      required: true,
    },
  ],
}
