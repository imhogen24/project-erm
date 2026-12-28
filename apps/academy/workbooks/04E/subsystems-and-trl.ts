import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SUBSYSTEMS_AND_TRL } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { lastNumber, totalInWords } from "../totals"
import { gaps, subsystems } from "./subsystem-tables"

const ofSubsystems = { section: "Subsystem totals" }

// P5.2: the parts of the primary approach with how ready each is, and what is still not
// known about them.
export const subsystemsAndTrl = defineTool({
  id: SUBSYSTEMS_AND_TRL,
  name: "Subsystems & TRL",
  workbook: "04E",
  tier: "both",
  fields: [
    // From P5.1 (feasibility.ts).
    {
      key: "assessedApproach",
      label: "Assessed approach",
      type: "text",
      systemFilled: true,
    },
    subsystems.field,
    lastNumber("lastSubsystem"),
    {
      ...totalInWords("averageCurrentTrl", "Average current TRL"),
      ...ofSubsystems,
    },
    {
      ...totalInWords("averageTargetTrl", "Average target TRL"),
      ...ofSubsystems,
    },
    {
      ...totalInWords(subsystems.count.key, subsystems.count.label),
      ...ofSubsystems,
    },
    ...registerFields(gaps, "lastGap", "Gap totals"),
  ],
})
