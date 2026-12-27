import { defineTool } from "@imhogen/engine/tools/define-tool"

import { RESEARCH_AIMS } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { objectives, questions } from "./inquiry-tables"

// P1.3: what the research must achieve, and the questions it answers. The sheet names
// the aim in its titles and has no cell for it.
export const researchAims = defineTool({
  id: RESEARCH_AIMS,
  name: "Aims, Questions & Hypotheses",
  workbook: "04A",
  tier: "both",
  fields: [
    {
      key: "aim",
      label: "Research aim",
      type: "longText",
      required: true,
    },
    ...registerFields(objectives, "lastObjective"),
    ...registerFields(questions, "lastQuestion"),
  ],
})
