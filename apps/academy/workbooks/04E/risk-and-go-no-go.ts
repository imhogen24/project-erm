import { defineTool } from "@imhogen/engine/tools/define-tool"

import { RISK_AND_GO_NO_GO } from "@/lib/tool-id"

import { summaryTable } from "../summary-table"
import { lastNumber, totalInWords } from "../totals"
import { risks, summaryRows } from "./risk-tables"
import { VERDICTS } from "./verdicts"

const totals = { section: "Totals" }

const decision = { section: "Formal feasibility result" }

// P5.4: the technical risk register, what all numbers of the phase say together, and the
// formal feasibility result.
export const riskAndGoNoGo = defineTool({
  id: RISK_AND_GO_NO_GO,
  name: "Risk & Go-No-Go",
  workbook: "04E",
  tier: "both",
  fields: [
    risks.field,
    lastNumber("lastRisk"),
    {
      ...totalInWords("highestInitialScore", "Highest initial score"),
      ...totals,
    },
    {
      ...totalInWords("highestResidualScore", "Highest residual score"),
      ...totals,
    },
    {
      ...totalInWords("criticalRisksOpen", "Critical risks open"),
      ...totals,
    },
    summaryTable("summary", "What the result rests on", summaryRows),
    {
      key: "verdict",
      label: "Feasibility Verdict",
      type: "select",
      options: [...VERDICTS],
      required: true,
      ...decision,
    },
    {
      key: "downstreamScope",
      label: "Target Downstream Scope",
      type: "text",
      systemFilled: true,
      ...decision,
    },
    {
      key: "basis",
      label: "Justification / Mandatory Exit Conditions",
      type: "longText",
      required: true,
      ...decision,
    },
  ],
})
