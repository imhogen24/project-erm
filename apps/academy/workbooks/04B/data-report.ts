import { defineTool } from "@imhogen/engine/tools/define-tool"

import { DATA_REPORT } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { summaryTable } from "../summary-table"
import { totalInWords } from "../totals"
import { parameters } from "./parameter-table"
import { summaryRows } from "./summary-rows"

// P2.5: the readings summed up as the figures later phases may use, then the phase in
// four lines that nobody types.
export const dataReport = defineTool({
  id: DATA_REPORT,
  name: "Data Verification & Rpt",
  workbook: "04B",
  tier: "both",
  fields: [
    ...registerFields(parameters, "lastParameter"),
    totalInWords("totalSamples", "Total samples"),
    summaryTable("summary", "Phase 2 executive summary", summaryRows),
  ],
})
