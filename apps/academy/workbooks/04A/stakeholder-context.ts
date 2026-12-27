import { defineTool } from "@imhogen/engine/tools/define-tool"

import { STAKEHOLDER_CONTEXT } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { boundaries, stakeholders } from "./tables"

// P1.2: who was asked, what the research covers and leaves out, and a drawing of
// both.
export const stakeholderContext = defineTool({
  id: STAKEHOLDER_CONTEXT,
  name: "Stakeholder & Context",
  workbook: "04A",
  tier: "both",
  fields: [
    ...registerFields(stakeholders, "lastStakeholder"),
    ...registerFields(boundaries, "lastBoundary"),
    {
      key: "contextDiagram",
      label: "System context & Pasteur's Quadrant framing diagram",
      type: "drawing",
      required: true,
    },
  ],
})
