import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PROCESS_SEQUENCE } from "@/lib/tool-id"
import { count, lastGiven } from "@/workbooks/process-parts"

import { FIRST_STEPS, stepColumns } from "./columns"

const EFFICIENCY = "Process cycle efficiency"

const value = (key: string, label: string) => count(key, label, EFFICIENCY)

// P1.3: every step of the process in order, with how long the work takes and how long
// things wait, and what that says of the whole line. The least number of steps is a
// limit of the project, so it is checked in lib/process-steps.ts and not here.
export const processSequence = defineTool({
  id: PROCESS_SEQUENCE,
  name: "Process Sequence & VSM",
  workbook: "03A",
  tier: "both",
  fields: [
    {
      key: "steps",
      label: "Current-state process sequence",
      type: "table",
      required: true,
      startsWithRow: FIRST_STEPS,
      confirmRemove: true,
      movableRows: true,
      columns: stepColumns,
    },
    lastGiven("lastStep"),
    value("totalSteps", "Total steps"),
    value("vaSteps", "VA steps"),
    value("bnvaSteps", "BNVA steps"),
    value("nvaSteps", "NVA steps"),
    value("nvaShare", "NVA share of steps"),
    value("vaCycle", "VA cycle (min)"),
    value("totalCycle", "Total cycle (min)"),
    value("totalWait", "Total wait (min)"),
    value("leadTime", "Total lead time (min)"),
    value("pce", "PCE"),
    value("targetPce", "Target PCE"),
    value("pceAgainstTarget", "PCE against target"),
    {
      key: "valueStreamMap",
      label: "Current-state value stream map",
      type: "drawing",
      required: true,
    },
  ],
})
