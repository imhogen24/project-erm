import { defineTool } from "@imhogen/engine/tools/define-tool"

import { EQUIPMENT_DATASHEETS } from "@/lib/tool-id"

import { lastNumber, totalInWords, total } from "../totals"
import { datasheetsTable } from "./tables"

// P4.2: the size, mass, supply, connections and finish of the main machines, and a
// drawing of how they stand. The sums and rules are in lib/equipment.ts.
export const equipmentDatasheets = defineTool({
  id: EQUIPMENT_DATASHEETS,
  name: "Equipment Datasheets",
  workbook: "03D",
  tier: "both",
  fields: [
    datasheetsTable,
    lastNumber("lastDatasheet"),
    {
      key: "customWithout",
      label: "Custom machines with no datasheet",
      type: "longText",
      systemFilled: true,
    },
    total("datasheetCount", "Datasheets"),
    totalInWords("completeCount", "Complete"),
    totalInWords("customCovered", "Custom machines covered"),
    {
      key: "arrangement",
      label: "Equipment general arrangement & nozzle interface sketches",
      type: "drawing",
      required: true,
    },
  ],
})
