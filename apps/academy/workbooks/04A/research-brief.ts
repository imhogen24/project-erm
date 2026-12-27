import { defineTool } from "@imhogen/engine/tools/define-tool"

import { RESEARCH_BRIEF } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { briefRows, FAILED, PASSED } from "./brief-rows"
import { clarifications } from "./clarification-table"

// P1.4: what the people of P1.2 asked and what came of it, then the phase in four
// lines that nobody types.
export const researchBrief = defineTool({
  id: RESEARCH_BRIEF,
  name: "Research Brief",
  workbook: "04A",
  tier: "both",
  fields: [
    ...registerFields(clarifications, "lastClarification"),
    {
      key: "brief",
      label: "Research problem definition brief",
      type: "table",
      readOnly: true,
      fixedRows: briefRows,
      columns: [
        { key: "section", label: "Section", type: "text" },
        {
          key: "outcome",
          label: "Outcome",
          type: "longText",
          systemFilled: true,
        },
        {
          key: "target",
          label: "Target",
          type: "longText",
          systemFilled: true,
        },
        { key: "source", label: "Source", type: "text" },
        { key: "owner", label: "Owner", type: "text" },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: [PASSED, FAILED],
          systemFilled: true,
          tones: { [PASSED]: "good", [FAILED]: "bad" },
          warnsOn: [FAILED],
        },
      ],
    },
  ],
})
