import { defineTool } from "@imhogen/engine/tools/define-tool"

import { INSTRUMENT_LOG } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { instruments } from "./instrument-table"

// P2.3: the instruments with their certificates, judged on the day of the report.
export const instrumentLog = defineTool({
  id: INSTRUMENT_LOG,
  name: "Instrument & Cal Log",
  workbook: "04B",
  tier: "both",
  fields: [
    {
      key: "reportDate",
      label: "Report Date",
      type: "date",
      notFuture: true,
      required: true,
    },
    ...registerFields(instruments, "lastInstrument"),
    totalInWords("expiredInstruments", "Expired"),
  ],
})
