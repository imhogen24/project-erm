import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PARITY_NOT_VERIFIED } from "@/lib/phase-audit"
import { RESEARCH_PARITY } from "@/lib/tool-id"

import { total, totalInWords } from "../totals"
import {
  phaseIndexTable,
  RESEARCH_AGREES,
  researchAuditsTable,
} from "./parity-tables"

// P8.1: the earlier phases of the research route, each with why it was skipped, and five
// audits of whether they still name the same questions, gaps, options, tests and
// instruments. All worked-out cells, totals and rules are in lib/research-parity.ts, and
// which audits a skipped phase makes unneeded in lib/needed-rows.ts.
export const researchParity = defineTool({
  id: RESEARCH_PARITY,
  name: "Parity & R&D Index",
  workbook: "04H",
  tier: "both",
  fields: [
    phaseIndexTable,
    researchAuditsTable,
    totalInWords("phasesVerified", "Phases verified"),
    total("phasesSkipped", "Phases skipped"),
    totalInWords("auditsPassed", "Audits passed"),
    total("brokenLinksCount", "Broken links"),
    {
      ...totalInWords("parity", "Parity"),
      tones: { [RESEARCH_AGREES]: "good", [PARITY_NOT_VERIFIED]: "bad" },
    },
  ],
})
