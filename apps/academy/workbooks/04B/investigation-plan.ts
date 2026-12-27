import { defineTool } from "@imhogen/engine/tools/define-tool"

import { INVESTIGATION_PLAN } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { objectives, protocols } from "./plan-tables"

// P2.1: what the team will measure, for which question and with what, and whether each
// place of work is safe.
export const investigationPlan = defineTool({
  id: INVESTIGATION_PLAN,
  name: "Investigation Plan",
  workbook: "04B",
  tier: "both",
  fields: [
    ...registerFields(
      objectives,
      "lastObjective",
      "Investigation objectives totals"
    ),
    ...registerFields(protocols, "lastProtocol", "Collection protocols totals"),
  ],
})
