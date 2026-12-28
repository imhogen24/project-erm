import { defineTool } from "@imhogen/engine/tools/define-tool"

import { EVIDENCE_AND_PRIOR_ART } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { evidence, priorArt } from "./evidence-tables"

const EVIDENCE_TOTALS = "Evidence totals"

const NOTICE = "Technical review"

// P3.3: what each kept source found, a technical comparison of earlier inventions, and
// a canvas for the PRISMA flow diagram and prior-art mechanism map.
export const evidenceAndPriorArt = defineTool({
  id: EVIDENCE_AND_PRIOR_ART,
  name: "Evidence & Prior Art",
  workbook: "04C",
  tier: "both",
  fields: [
    ...registerFields(evidence, "lastEvidence", EVIDENCE_TOTALS),
    {
      ...totalInWords("unpickedSources", "Included sources with no evidence"),
      section: EVIDENCE_TOTALS,
    },
    {
      key: "notice",
      label: NOTICE,
      type: "instruction",
      content:
        "This is a technical review only. It is not a legal opinion on patents or on freedom to operate (FTO).",
      section: NOTICE,
    },
    ...registerFields(priorArt, "lastPriorArt", "Prior-art totals"),
    {
      key: "prismaDiagram",
      label: "PRISMA 2020 flow diagram & prior-art taxonomy",
      type: "drawing",
      required: true,
    },
  ],
})
