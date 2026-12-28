import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PORTFOLIO_LOCK } from "@/lib/tool-id"

import { total, totalInWords } from "../totals"
import { checklistTable, hoursTable } from "./lock-tables"

// P7.3: what is ready for closing, the slides of the defence, and the hours the team
// really worked. What it works out is in lib/portfolio-lock.ts.
export const portfolioLock = defineTool({
  id: PORTFOLIO_LOCK,
  name: "Portfolio & Vault Lock",
  workbook: "02G",
  tier: "both",
  fields: [
    checklistTable,
    {
      key: "slides",
      label: "Defence slides",
      type: "fileLink",
      pdfOnly: true,
      required: true,
    },
    hoursTable,
    total("estimatedHours", "Estimated hours"),
    total("actualHours", "Actual hours"),
    totalInWords("varianceHours", "Variance"),
    totalInWords("variancePercent", "Variance (%)"),
    totalInWords("estimate", "Estimate"),
  ],
})
