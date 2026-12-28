import { defineTool } from "@imhogen/engine/tools/define-tool"

import { MASTER_SPEC, TEST_VS_SPEC } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { POWER_ON_CLEARED, POWER_ON_HOLD } from "./lists"
import { POWER_LOCK, testsTable } from "./test-table"

// P6.3: what the machine reached in its tests, against the specification of the first
// phase. That table is inherited and never shown: it follows drafts live and is kept
// with the record on submission, so an approved phase keeps the targets it was judged
// by. The worked-out cells, totals and rules are in lib/prototype-tests.ts.
export const testVsSpec = defineTool({
  id: TEST_VS_SPEC,
  name: "Test vs Spec & ECO",
  workbook: "02F",
  tier: "both",
  fields: [
    {
      key: "powerOn",
      label: "Power-on",
      type: "text",
      systemFilled: true,
      tones: { [POWER_ON_CLEARED]: "good" },
      warns: { startsWith: POWER_ON_HOLD },
    },
    // Why the results are locked, and empty while they are not.
    {
      key: POWER_LOCK,
      label: "Results locked",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "specifications",
      label: "Master design specification",
      type: "table",
      inherited: { tool: MASTER_SPEC, field: "specifications" },
      hidden: true,
      columns: [{ key: "id", label: "Spec ID", type: "text" }],
    },
    testsTable,
    lastNumber("lastTest"),
    totalInWords("passed", "Passed"),
    totalInWords("passRate", "Pass rate"),
    totalInWords("failed", "Failed"),
    totalInWords("notRun", "Not run"),
    {
      key: "testPhotos",
      label: "Test rig and trial photos",
      type: "drawing",
      required: true,
    },
  ],
})
