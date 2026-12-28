import { defineTool } from "@imhogen/engine/tools/define-tool"

import { POC_EVAL } from "@/lib/tool-id"

import { summaryTable } from "../summary-table"
import { lastNumber, totalInWords } from "../totals"
import { evaluationsTable, summaryRows } from "./eval-tables"

// P7.5: the TRL evaluation against the trials of P7.4, and the phase summed up in four
// lines. The release list, checks and sign-offs live on the phase page.
export const pocEval = defineTool({
  id: POC_EVAL,
  name: "PoC Eval & RG-7",
  workbook: "04G",
  tier: "both",
  fields: [
    evaluationsTable,
    lastNumber("lastEvaluation"),
    totalInWords("averageTrl", "Average TRL"),
    totalInWords("atTarget", "Capabilities at target"),
    summaryTable("summary", "Executive summary", summaryRows),
  ],
})
