import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CAPACITY_BASIS } from "@/lib/tool-id"
import { count, lastGiven } from "@/workbooks/process-parts"

import { FIRST_STATIONS, stationColumns } from "./columns"

const SHIFT = "Shift capacity basis & takt time"

const typed = (key: string, label: string) => ({
  key,
  label,
  type: "number" as const,
  required: true,
  section: SHIFT,
})

// P2.1: the shift and the demand, which give the takt, and the stations with what each
// takes for one batch. The run times are the means of the trials on P2.2.
export const capacityBasis = defineTool({
  id: CAPACITY_BASIS,
  name: "Capacity Basis",
  workbook: "03B",
  tier: "both",
  fields: [
    typed("shift", "Planned Shift Duration (min/shift)"),
    typed("breaks", "Scheduled Breaks & Sanitation (min/shift)"),
    typed("throughput", "Target Line Throughput (kg/hr)"),
    typed("batch", "Standard Batch / Lot Size (kg/batch)"),
    count("netTime", "Net Available Time (min/shift)", SHIFT),
    count("shiftHours", "Planned Shift Hours (hrs/shift)", SHIFT),
    count("shiftOutput", "Target Shift Output (kg/shift)", SHIFT),
    count("batches", "Required Batches/Shift", SHIFT),
    count("takt", "System Takt Time (min/batch)", SHIFT),
    count("taktRate", "Takt Rate (batches/hr)", SHIFT),
    {
      key: "stations",
      label: "Workstation cycle breakdown",
      type: "table",
      required: true,
      startsWithRow: FIRST_STATIONS,
      confirmRemove: true,
      columns: stationColumns,
    },
    lastGiven("lastStation"),
    count("totalRun", "Observed run (min)"),
    count("totalSetup", "Setup (min)"),
    count("totalDowntime", "Unplanned downtime (min)"),
    count("totalWait", "Wait (min)"),
    count("longestCycle", "Longest effective cycle"),
    count("downtimeIncluded", "Downtime included"),
  ],
})
