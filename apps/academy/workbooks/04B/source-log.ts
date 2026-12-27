import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SOURCE_LOG } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { limitations, sources } from "./source-tables"

const SOURCE_TOTALS = "Source audit totals"

const LIMITATION_TOTALS = "Limitations totals"

// P2.2: older records the team wants to rely on, and what is still unknown.
export const sourceLog = defineTool({
  id: SOURCE_LOG,
  name: "Source & Gap Log",
  workbook: "04B",
  tier: "both",
  fields: [
    ...registerFields(sources, "lastSource", SOURCE_TOTALS),
    { ...totalInWords("acceptedSources", "Accepted"), section: SOURCE_TOTALS },
    { ...totalInWords("excludedSources", "Excluded"), section: SOURCE_TOTALS },
    ...registerFields(limitations, "lastLimitation", LIMITATION_TOTALS),
  ],
})
