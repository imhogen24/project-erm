import { defineTool } from "@imhogen/engine/tools/define-tool"

import { DESIGN_BASIS, EQUIPMENT_SCHEDULE } from "@/lib/tool-id"

import { unitOperationsTable } from "../unit-operations"
import { lastNumber, total, totalInWords } from "../totals"
import { UNITS } from "./equipment"
import { scheduleTable } from "./tables"

// P4.1: every machine of the line with its duty, material and power, and whether it is
// bought or designed. The sums and rules are in lib/equipment.ts.
export const equipmentSchedule = defineTool({
  id: EQUIPMENT_SCHEDULE,
  name: "Equipment Schedule",
  workbook: "03D",
  tier: "both",
  fields: [
    // From the approved line (server/phases/around-screen.ts).
    {
      key: "peakCase",
      label: "Peak wet-season case",
      type: "longText",
      systemFilled: true,
    },
    scheduleTable,
    lastNumber("lastEquipment"),
    total("machineCount", "Machines"),
    total("boughtCount", "Bought"),
    total("customCount", "Custom"),
    totalInWords("installedPower", "Installed power"),
    totalInWords("unitsCovered", "Unit operations covered"),
    // The units the machines are judged by, as they are in P3 until the phase is
    // submitted, and from then on as they were.
    {
      key: UNITS,
      label: "Unit operations of the line",
      type: "table",
      inherited: { tool: DESIGN_BASIS, field: unitOperationsTable.key },
      systemFilled: true,
      hidden: true,
      columns: [
        { key: "id", label: "Unit ID", type: "text" },
        { key: "name", label: "Unit Operation Name", type: "text" },
      ],
    },
  ],
})
