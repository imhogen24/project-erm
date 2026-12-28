import { defineTool } from "@imhogen/engine/tools/define-tool"

import { RAW_TEST_DATA } from "@/lib/tool-id"

import { totalInWords } from "../totals"
import { registerCopy } from "../instrument-picks"
import {
  log,
  measured,
  reached,
  TESTING_LOCK,
  workedOutGrid,
} from "./run-log-table"
import { TESTING_CLEARED, TESTING_ON_HOLD } from "./testing-clearance"

// P6.3: what was measured in each run of the plan. Nothing in it can be typed before the
// plan is approved and the checks of P6.2 are cleared.
export const rawTestData = defineTool({
  id: RAW_TEST_DATA,
  name: "Raw Test Data Log",
  workbook: "04F",
  tier: "both",
  fields: [
    {
      key: "testing",
      label: "Testing",
      type: "text",
      systemFilled: true,
      tones: { [TESTING_CLEARED]: "good" },
      warns: { startsWith: TESTING_ON_HOLD },
    },
    // Why nothing can be typed, and empty while it can.
    {
      key: TESTING_LOCK,
      label: "Testing locked",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    registerCopy,
    log,
    totalInWords("validRuns", "Valid runs"),
    totalInWords("flaggedRuns", "Flagged"),
    totalInWords("excludedRuns", "Excluded"),
    reached,
    measured,
    workedOutGrid,
  ],
})
