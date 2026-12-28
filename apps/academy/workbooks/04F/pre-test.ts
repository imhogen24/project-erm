import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PRE_TEST } from "@/lib/tool-id"

import { registerCopy } from "../instrument-picks"
import { lastNumber, totalInWords } from "../totals"
import { checks, uncertainty } from "./pre-test-tables"
import { TESTING_CLEARED, TESTING_ON_HOLD } from "./testing-clearance"

const inBox = (section: string, key: string, label: string) => ({
  ...totalInWords(key, label),
  section,
})

const CLEARANCE = "Test clearance"

const BUDGET = "Uncertainty totals"

// P6.2: whether the rig is safe and its instruments are calibrated, and how exact the
// measurements are. P6.3 stays locked until this screen and the supervisor clear it.
export const preTest = defineTool({
  id: PRE_TEST,
  name: "Pre-Test & Uncertainty",
  workbook: "04F",
  tier: "both",
  fields: [
    registerCopy,
    checks.field,
    lastNumber("lastCheck"),
    inBox(CLEARANCE, checks.count.key, checks.count.label),
    inBox(CLEARANCE, "testPlan", "Test plan"),
    {
      ...inBox(CLEARANCE, "testing", "Testing"),
      tones: { [TESTING_CLEARED]: "good", [TESTING_ON_HOLD]: "bad" },
    },
    uncertainty.field,
    lastNumber("lastQuantity"),
    inBox(BUDGET, uncertainty.count.key, uncertainty.count.label),
    inBox(BUDGET, "uncertaintyLimit", "Limit"),
    {
      key: "rigPhoto",
      label: "Test rig & instrumentation photo",
      type: "drawing",
      required: true,
    },
  ],
})
