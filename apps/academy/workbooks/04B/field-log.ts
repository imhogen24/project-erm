import { defineTool } from "@imhogen/engine/tools/define-tool"

import { FIELD_LOG } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { readings } from "./reading-table"

// P2.4: every reading with its day, its instrument and whether it can be trusted.
export const fieldLog = defineTool({
  id: FIELD_LOG,
  name: "Field Measurement Log",
  workbook: "04B",
  tier: "both",
  fields: [
    ...registerFields(readings, "lastReading"),
    totalInWords("openFlags", "Flags not settled"),
    totalInWords("estimates", "Estimates"),
    {
      key: "setupPhotos",
      label:
        "Field setup, thermocouple placement & calibration evidence photos",
      type: "drawing",
      required: true,
    },
  ],
})
