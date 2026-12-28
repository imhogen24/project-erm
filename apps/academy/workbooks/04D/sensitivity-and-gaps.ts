import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SENSITIVITY_AND_GAPS, TECH_REGISTRY } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { lastNumber, totalInWords } from "../totals"
import { SENSITIVE } from "./sensitivity"
import { gaps, scenarios } from "./sensitivity-tables"
import { alternatives } from "./tables"

const RESULT = "Sensitivity result"

// P4.4: whether the same option wins when the weights change, and where the open
// questions go.
export const sensitivityAndGaps = defineTool({
  id: SENSITIVITY_AND_GAPS,
  name: "Sensitivity & Gaps",
  workbook: "04D",
  tier: "both",
  fields: [
    scenarios.field,
    lastNumber("lastScenario"),
    {
      key: "scenarioScores",
      label: "Scores in each scenario",
      type: "itemGrid",
      itemsFrom: {
        field: scenarios.field.key,
        column: "id",
        describedBy: "name",
      },
      itemName: "scenario",
      rowName: { one: "option", many: "options" },
      rows: {
        from: {
          tool: TECH_REGISTRY,
          field: alternatives.field.key,
          column: "id",
          shows: [
            { key: "id", label: "Alt ID" },
            { key: "shortName", label: "Short Name" },
          ],
        },
      },
      before: [{ key: "base", label: "Base Case", type: "worked" }],
      cells: [{ key: "total", label: "Weighted total", type: "worked" }],
    },
    { ...totalInWords("baseWinner", "Base winner"), section: RESULT },
    { ...totalInWords("sameWinner", "Same winner"), section: RESULT },
    {
      ...totalInWords("robustness", "Result"),
      section: RESULT,
      warns: { endsWith: SENSITIVE },
    },
    ...registerFields(gaps, "lastGap", "Gap totals"),
    {
      key: "radarMap",
      label: "Technology radar & positioning map",
      type: "drawing",
      required: true,
    },
  ],
})
