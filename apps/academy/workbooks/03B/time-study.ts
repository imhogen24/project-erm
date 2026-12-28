import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CAPACITY_BASIS, TIME_STUDY } from "@/lib/tool-id"
import { count, growingTable, lastGiven } from "@/workbooks/process-parts"

import {
  LEAST_LIMITATIONS,
  limitationColumns,
  oeeColumns,
  trialColumns,
  type ColumnInput,
} from "./columns"

// One row for each station of P2.1. What is typed stays with the station's ID
// (lib/followed-rows.ts).
const perStation = (key: string, label: string, columns: ColumnInput[]) => ({
  key,
  label,
  type: "table" as const,
  required: true,
  rowsFrom: { tool: CAPACITY_BASIS, field: "stations", keyedBy: "id" },
  columns,
})

const LINE = "Line output and OEE"

// P2.2: five timed trials for each station, how well each is used, and what the numbers
// cannot say.
export const timeStudy = defineTool({
  id: TIME_STUDY,
  name: "Time Study & OEE",
  workbook: "03B",
  tier: "both",
  fields: [
    perStation("trials", "Stopwatch cycle-time study", trialColumns),
    perStation("oee", "Downtime-inclusive OEE", oeeColumns),
    count("fewestBatches", "Fewest batches per shift", LINE),
    count("outputNow", "Line output now (kg/hr)", LINE),
    count("capacity", "Capacity at the longest cycle (kg/hr)", LINE),
    count("lowestOee", "Lowest station OEE", LINE),
    count("averageOee", "Average OEE", LINE),
    count("targetOee", "Target OEE", LINE),
    count("againstTarget", "Against target", LINE),
    growingTable(
      "limitations",
      "Data limitations & measurement variance log",
      LEAST_LIMITATIONS,
      limitationColumns
    ),
    lastGiven("lastLimitation"),
    count("limitationsLogged", "Limitations logged"),
  ],
})
