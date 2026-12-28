import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SCOPE_AND_TWI } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { sops, steps } from "./scope-tables"

const STEP_TOTALS = "TWI totals"

// P7.1: which instruction covers which area, and every step of the work with its key
// point and the reason why. The least number of steps is a limit of the project
// (lib/limited-rows.ts).
export const scopeAndTwi = defineTool({
  id: SCOPE_AND_TWI,
  name: "Scope & TWI Breakdown",
  workbook: "03G",
  tier: "both",
  fields: [
    ...registerFields(sops, "lastSop", "SOP totals"),
    ...registerFields(steps, "lastStep", STEP_TOTALS),
    {
      ...totalInWords("totalMinutes", "Total standard time (min)"),
      section: STEP_TOTALS,
    },
  ],
})
