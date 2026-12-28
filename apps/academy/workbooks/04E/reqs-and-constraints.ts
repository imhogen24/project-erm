import { defineTool } from "@imhogen/engine/tools/define-tool"

import { REQS_AND_CONSTRAINTS } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { lastNumber, total } from "../totals"
import { approaches, requirements } from "./requirement-tables"

// P5.1: what a solution must meet, and the approaches that could.
export const reqsAndConstraints = defineTool({
  id: REQS_AND_CONSTRAINTS,
  name: "Req & Constraints",
  workbook: "04E",
  tier: "both",
  fields: [
    ...registerFields(requirements, "lastRequirement"),
    total("blockers", "Blockers"),
    approaches.field,
    lastNumber("lastApproach"),
  ],
})
