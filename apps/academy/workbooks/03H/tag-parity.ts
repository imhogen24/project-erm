import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PARITY_NOT_VERIFIED } from "@/lib/phase-audit"
import { TAG_PARITY } from "@/lib/tool-id"

import { total, totalInWords } from "../totals"
import { phaseIndexTable, tagAuditsTable, TAGS_AGREE } from "./tag-tables"

// P8.1: the approved phases of a process route, and five audits of whether flow diagram,
// equipment, controls and work instructions still name the same machines and instruments.
// All worked-out cells, totals and rules are in lib/tag-parity.ts, and which audits a
// route does not need in lib/needed-rows.ts.
export const tagParity = defineTool({
  id: TAG_PARITY,
  name: "Tag Parity & Index",
  workbook: "03H",
  tier: "both",
  fields: [
    phaseIndexTable,
    tagAuditsTable,
    totalInWords("phasesVerified", "Phases verified"),
    total("phasesNotNeeded", "Phases not needed"),
    totalInWords("auditsPassed", "Audits passed"),
    total("brokenLinksCount", "Broken links"),
    {
      ...totalInWords("parity", "Parity"),
      tones: { [TAGS_AGREE]: "good", [PARITY_NOT_VERIFIED]: "bad" },
    },
  ],
})
