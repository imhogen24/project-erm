import { defineTool } from "@imhogen/engine/tools/define-tool"

import { RESEARCH_VAULT } from "@/lib/tool-id"

import { hoursSumFields } from "../closing-tables"
import { lastNumber } from "../totals"
import {
  checklistTable,
  designTargetsTable,
  handoffsTable,
  hoursTable,
  limitsTable,
  lineBasisTable,
} from "./vault-tables"

// P8.3: what is ready for closing, the limits of the research, the hours the team worked,
// and what should follow. What it works out is in lib/research-vault.ts, and which rows
// a skipped phase leaves out in lib/needed-rows.ts.
export const researchVault = defineTool({
  id: RESEARCH_VAULT,
  name: "Vault, Hours & Handoff",
  workbook: "04H",
  tier: "both",
  fields: [
    checklistTable,
    limitsTable,
    hoursTable,
    ...hoursSumFields,
    handoffsTable,
    lastNumber("lastHandoff"),
    designTargetsTable,
    lastNumber("lastTarget"),
    lineBasisTable,
    lastNumber("lastValue"),
  ],
})
