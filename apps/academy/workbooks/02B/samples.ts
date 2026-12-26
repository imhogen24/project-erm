import { defineTool } from "@imhogen/engine/tools/define-tool"

import { DESIGN_BRIEF } from "@/lib/tool-id"

// A sample for development and tests (server/workbook-tools.ts), so that the
// second phase has a screen.
export const conceptNote = defineTool({
  id: "S3",
  name: "Concept note",
  workbook: "02B",
  tier: "both",
  fields: [
    {
      key: "primaryObjective",
      label: "Primary Objective",
      type: "longText",
      inherited: { tool: DESIGN_BRIEF, field: "primaryObjective" },
    },
    { key: "concept", label: "Concept", type: "longText", required: true },
  ],
})
