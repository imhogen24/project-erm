import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SITE_UTILITY_BALANCE } from "@/lib/tool-id"

import { lastNumber } from "../totals"
import {
  equipmentDemandTable,
  otherConsumersTable,
  siteAdequacyTable,
  totalDemandTable,
} from "./utilities"

// P4.3: electrical, water, compressed air and thermal demand for every machine of P4.1
// and other consumers, compared against verified site supply limits. Sums and checks are
// in lib/utility-balance.ts.
export const siteUtilityBalance = defineTool({
  id: SITE_UTILITY_BALANCE,
  name: "Site Utility Balance",
  workbook: "03D",
  tier: "both",
  fields: [
    {
      key: "powerFactor",
      label: "Plant Power Factor (cos phi)",
      type: "number",
      required: true,
    },
    equipmentDemandTable,
    otherConsumersTable,
    lastNumber("lastConsumer"),
    totalDemandTable,
    siteAdequacyTable,
    {
      key: "notes",
      label: "Notes",
      type: "longText",
    },
  ],
})
