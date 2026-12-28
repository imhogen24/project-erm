import { defineTool } from "@imhogen/engine/tools/define-tool"

import { RESEARCH_BRIEF } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { summaryTable } from "../summary-table"
import { briefRows } from "./brief-rows"
import { clarifications } from "./clarification-table"

// P1.4: what the people of P1.2 asked and what came of it, then the phase in four
// lines that nobody types.
export const researchBrief = defineTool({
  id: RESEARCH_BRIEF,
  name: "Research Brief",
  workbook: "04A",
  tier: "both",
  fields: [
    ...registerFields(clarifications, "lastClarification"),
    summaryTable("brief", "Research problem definition brief", briefRows),
  ],
})
