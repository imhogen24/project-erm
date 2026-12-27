import { defineTool } from "@imhogen/engine/tools/define-tool"

import { EQUIPMENT_LIST } from "@/lib/tool-id"
import { lastNumber } from "@/workbooks/02A/totals"

import { EQUIPMENT, equipmentColumns } from "./equipment"

// A sample for development and tests (server/workbook-tools.ts), from the tabs P4.1
// and P4.2 of 03D, whose real screens replace it. Its custom rows are the first
// results that can start a linked project (results.ts).
export const equipmentList = defineTool({
  id: EQUIPMENT_LIST,
  name: "Equipment list",
  workbook: "03D",
  tier: "both",
  fields: [
    {
      key: EQUIPMENT,
      label: "Equipment list",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Tag ID",
          type: "text",
          numbered: { prefix: "EQ-", digits: 2, keptIn: "lastEquipment" },
        },
        ...equipmentColumns.map((column) => {
          const { key } = column
          const required = "required" in column

          const label =
            "unit" in column ? `${column.label} (${column.unit})` : column.label

          return column.type === "select"
            ? {
                key,
                label,
                required,
                type: "select" as const,
                options: [...column.options],
              }
            : { key, label, required, type: column.type }
        }),
      ],
    },
    lastNumber("lastEquipment"),
  ],
})
