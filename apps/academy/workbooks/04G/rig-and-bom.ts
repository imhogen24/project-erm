import { defineTool } from "@imhogen/engine/tools/define-tool"

import { RIG_AND_BOM } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { architecture, parts } from "./rig-tables"

const COSTS = "Bill of materials totals"

const ofCosts = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: COSTS,
})

// P7.2: the parts of the rig, what they cost against the budget cap the supervisor sets,
// and a drawing of it.
export const rigAndBom = defineTool({
  id: RIG_AND_BOM,
  name: "Arch & PoC BOM",
  workbook: "04G",
  tier: "both",
  fields: [
    ...registerFields(architecture, "lastSubsystem", "Architecture totals"),
    ...registerFields(parts, "lastPart", COSTS),
    ofCosts("pocCost", "Total PoC cost"),
    ofCosts("budgetCap", "Budget cap"),
    {
      ...ofCosts("budgetLeft", "Left under the cap"),
      warns: { endsWith: " over" },
    },
    {
      key: "schematic",
      label: "Benchtop PoC architecture schematic & instrumentation layout",
      type: "drawing",
      required: true,
    },
  ],
})
