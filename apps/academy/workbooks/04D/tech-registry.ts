import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CRITERIA_AND_WEIGHTS, TECH_REGISTRY } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { alternatives, criteria } from "./tables"

const OPTION_TOTALS = "Option totals"

// P4.2: the options, how far their data can be trusted, and one number for each option
// on each criterion of P4.1.
export const techRegistry = defineTool({
  id: TECH_REGISTRY,
  name: "Tech & Market Registry",
  workbook: "04D",
  tier: "both",
  fields: [
    ...registerFields(alternatives, "lastAlternative", OPTION_TOTALS),
    {
      ...totalInWords("measuredOptions", "Measured or from literature"),
      section: OPTION_TOTALS,
    },
    {
      ...totalInWords("highCredibility", "High credibility"),
      section: OPTION_TOTALS,
    },
    { ...totalInWords("averageTrl", "Average TRL"), section: OPTION_TOTALS },
    {
      key: "rawData",
      label: "Normalized raw performance data",
      type: "itemGrid",
      required: true,
      itemsFrom: {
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
            { key: "unit", label: "Unit" },
            { key: "direction", label: "Direction" },
            { key: "name", label: "Criterion Name" },
          ],
        },
      },
      cells: [
        {
          key: "value",
          label: "Value",
          type: "number",
          min: 0,
          max: 1_000_000_000,
          decimals: 4,
        },
      ],
    },
    {
      ...totalInWords("valuesFilled", "Values filled in"),
      section: "Performance data totals",
    },
  ],
})
