import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SOURCE_LOG } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { limitations, sources } from "./source-tables"

// P2.2: older records the team wants to rely on, and what is still unknown.
export const sourceLog = defineTool({
  id: SOURCE_LOG,
  name: "Source & Gap Log",
  workbook: "04B",
  tier: "both",
  fields: [
    ...registerFields(sources, "lastSource"),
    totalInWords("acceptedSources", "Accepted"),
    totalInWords("excludedSources", "Excluded"),
    ...registerFields(limitations, "lastLimitation"),
  ],
})
