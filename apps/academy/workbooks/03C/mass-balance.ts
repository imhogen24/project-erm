import { defineTool } from "@imhogen/engine/tools/define-tool"

import { MASS_BALANCE } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import {
  plantClosureTable,
  streamsTable,
  unitClosuresTable,
} from "./mass-balance-tables"

// P3.2: every material stream into, between and out of the line's unit operations,
// with live wet/dry moisture, overall plant conservation and unit-by-unit closure.
export const massBalance = defineTool({
  id: MASS_BALANCE,
  name: "Mass Balance Streams",
  workbook: "03C",
  tier: "both",
  fields: [
    streamsTable,
    lastNumber("lastStream"),
    plantClosureTable,
    unitClosuresTable,
    totalInWords("unitsClosed", "Units closed"),
    totalInWords("largestUnitError", "Largest unit error"),
    totalInWords("largestPlantError", "Largest plant error"),
  ],
})
