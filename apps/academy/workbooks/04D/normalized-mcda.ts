import { defineTool } from "@imhogen/engine/tools/define-tool"

import {
  CRITERIA_AND_WEIGHTS,
  NORMALIZED_MCDA,
  TECH_REGISTRY,
} from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { alternatives, criteria } from "./tables"
import { tradeoffs } from "./tradeoff-table"

// P4.3: the scores from 1 to 5 and the ranking, which nobody types, and what speaks for
// and against each option.
export const normalizedMcda = defineTool({
  id: NORMALIZED_MCDA,
  name: "Normalized MCDA & Chart",
  workbook: "04D",
  tier: "both",
  fields: [
    {
      key: "scores",
      label: "Normalized MCDA matrix",
      type: "itemGrid",
      itemsFrom: {
        tool: TECH_REGISTRY,
        field: alternatives.field.key,
        column: "id",
        describedBy: "shortName",
      },
      itemName: "option",
      rowName: { one: "criterion", many: "criteria" },
      rows: {
        from: {
          tool: CRITERIA_AND_WEIGHTS,
          field: criteria.field.key,
          column: "id",
          shows: [
            { key: "id", label: "Crit ID" },
            { key: "name", label: "Criterion Name" },
          ],
        },
      },
      before: [{ key: "weight", label: "Weight", type: "worked" }],
      cells: [{ key: "score", label: "Score", type: "worked" }],
      foot: [
        { key: "total", label: "Weighted total" },
        { key: "rank", label: "Rank", across: true },
      ],
    },
    { ...totalInWords("winner", "Winner"), section: "Result" },
    {
      key: "scoreChart",
      label: "Weighted total of each option",
      type: "diagram",
      kind: "chart",
      from: {},
      worksFrom: ["scores"],
      name: { column: "option", label: "Option" },
      series: [{ column: "score", as: "bars", label: "Weighted total" }],
    },
    tradeoffs.field,
    lastNumber("lastTradeoff"),
  ],
})
