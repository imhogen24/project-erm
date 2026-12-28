import { defineTool } from "@imhogen/engine/tools/define-tool"

import { TRADE_STUDY_AND_SUPPLY } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { CAPACITY, costs, readiness } from "./trade-tables"

// P5.3: what each approach costs to buy and to run, and whether the site is ready for
// the primary one.
export const tradeStudyAndSupply = defineTool({
  id: TRADE_STUDY_AND_SUPPLY,
  name: "Trade Study & Supply",
  workbook: "04E",
  tier: "both",
  fields: [
    {
      key: CAPACITY,
      label: "Target Capacity (t/yr)",
      type: "number",
      required: true,
    },
    costs,
    {
      key: "costChart",
      label: "CAPEX and annual OPEX of each approach",
      type: "diagram",
      kind: "chart",
      from: { rows: costs.key },
      name: { column: "id" },
      series: [
        { column: "capex", as: "bars", label: "CAPEX" },
        { column: "annual", as: "bars", label: "Annual OPEX" },
      ],
      unit: "GHS",
    },
    ...registerFields(readiness, "lastAudit"),
  ],
})
