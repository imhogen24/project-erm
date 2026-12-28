import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PARITY_INDEX } from "@/lib/tool-id"

import { total, totalInWords } from "../totals"
import {
  PARITY_NOT_VERIFIED,
  PARITY_VERIFIED,
  auditsTable,
  deliverablesTable,
  specificationsTable,
} from "./parity-tables"

const ofSpecs = { section: "Specification totals" }

const ofParity = { section: "Parity totals" }

// P7.1: consolidates P1–P6 approved deliverables, traces every P1.6 specification to
// prototype tests, DFMA checks or an explanation, and runs the five cross-phase parity
// audits (QA-01 to QA-05). All worked-out cells, totals and rules are in
// lib/parity-index.ts.
export const parityIndex = defineTool({
  id: PARITY_INDEX,
  name: "Parity & TDP Index",
  workbook: "02G",
  tier: "both",
  fields: [
    deliverablesTable,
    specificationsTable,
    { ...totalInWords("specsSettled", "Settled"), ...ofSpecs },
    { ...total("specsNotMet", "Not met"), ...ofSpecs },
    auditsTable,
    { ...totalInWords("phasesVerified", "Phases verified"), ...ofParity },
    { ...totalInWords("auditsPassed", "Audits passed"), ...ofParity },
    { ...total("brokenLinksCount", "Broken links"), ...ofParity },
    {
      ...totalInWords("parity", "Parity"),
      ...ofParity,
      tones: {
        [PARITY_VERIFIED]: "good",
        [PARITY_NOT_VERIFIED]: "bad",
      },
    },
  ],
})
