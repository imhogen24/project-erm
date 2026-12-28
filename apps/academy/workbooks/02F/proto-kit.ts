import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PROTO_KIT } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { kitsTable, stepsTable } from "./tables"

const ofKits = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Kit totals",
})

const ofSteps = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Build traveler totals",
})

// P6.1: the kits the team makes or buys, and the workshop steps in the order of work.
// The totals and the rules beyond the cells' own are in lib/proto-kit.ts.
export const protoKit = defineTool({
  id: PROTO_KIT,
  name: "Proto Plan & Kit",
  workbook: "02F",
  tier: "both",
  fields: [
    kitsTable,
    lastNumber("lastKit"),
    ofKits("kitsCertified", "Certified"),
    ofKits("kitsKitted", "Kitted"),
    ofKits("pieces", "Pieces"),
    ofKits("kitCost", "Estimated cost"),
    ofKits("budgetCap", "Prototype budget cap"),
    {
      ...ofKits("budgetLeft", "Left in the prototype budget"),
      warns: { endsWith: " over" },
    },
    stepsTable,
    lastNumber("lastStep"),
    ofSteps("filesReady", "Files ready"),
    ofSteps("stepsComplete", "Steps complete"),
    ofSteps("estimatedHours", "Estimated hours"),
    ofSteps("actualHours", "Actual hours"),
    ofSteps("maxHours", "Maximum build hours"),
    {
      ...ofSteps("hoursLeft", "Hours left"),
      warns: { endsWith: " over" },
    },
  ],
})
