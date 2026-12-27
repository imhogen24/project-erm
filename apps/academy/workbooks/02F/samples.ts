import { defineTool } from "@imhogen/engine/tools/define-tool"

import { testKinds } from "@/db/project-lists"
import { NOT_RUN } from "@/lib/failed-tests"

import {
  FAIL,
  PASS,
  PENDING,
  PROTOTYPE_TESTS,
  safetyChecks,
  tests,
} from "./rows"

// A sample for development and tests (server/workbook-tools.ts), from the tabs P6.2 and
// P6.3 of 02F, whose real screens replace it. Only the results are typed in: the real
// screen works out Pass and Fail itself.

export const prototypeTests = defineTool({
  id: PROTOTYPE_TESTS,
  name: "Safety checks and tests",
  workbook: "02F",
  tier: "both",
  fields: [
    {
      key: "safety",
      label: "Safety checks",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: safetyChecks.map((row) => ({ ...row })),
      columns: [
        { key: "fitId", label: "Fit ID", type: "text" },
        { key: "item", label: "Safety / Fit Check Item", type: "text" },
        {
          key: "result",
          label: "Result",
          type: "select",
          options: [PASS, FAIL, PENDING],
          required: true,
        },
      ],
    },
    {
      key: "tests",
      label: "Tests",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: tests.map((row) => ({ ...row })),
      columns: [
        { key: "testId", label: "Test ID", type: "text" },
        {
          key: "metric",
          label: "P1.6 Spec / Performance Metric",
          type: "text",
        },
        {
          key: "kind",
          label: "Kind",
          type: "select",
          options: [...testKinds],
        },
        { key: "limit", label: "Target Limit", type: "text" },
        { key: "measured", label: "Measured Result", type: "text" },
        {
          key: "result",
          label: "Test Result",
          type: "select",
          options: [PASS, FAIL, NOT_RUN],
          required: true,
        },
      ],
    },
  ],
})
