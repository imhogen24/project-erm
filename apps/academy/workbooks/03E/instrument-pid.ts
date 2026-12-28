import { defineTool } from "@imhogen/engine/tools/define-tool"

import { EQUIPMENT } from "@/lib/equipment"
import { EQUIPMENT_SCHEDULE, INSTRUMENT_PID } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import {
  channelsTable,
  instrumentsTable,
  MACHINES,
  sheetsTable,
} from "./instrument-tables"

// One line of what is in one place and missing in another.
const orphanLine = (key: string, label: string) => ({
  key,
  label,
  type: "longText" as const,
  systemFilled: true,
  section: "Tags that do not match",
})

// P5.2: every instrument of the line, the control drawings with their tags, and the size
// of the controller. The sums and rules are in lib/instruments.ts.
export const instrumentPid = defineTool({
  id: INSTRUMENT_PID,
  name: "Instrument & P&ID",
  workbook: "03E",
  tier: "both",
  fields: [
    instrumentsTable,
    lastNumber("lastInstrument"),
    sheetsTable,
    lastNumber("lastSheet"),
    channelsTable,
    totalInWords("tagsOnSheets", "Tags on a P&ID"),
    totalInWords("plcSynced", "PLC sync"),
    totalInWords("activeChannels", "Active channels"),
    totalInWords("chosenChannels", "Channels chosen"),
    totalInWords("spareChannels", "Spare"),
    orphanLine("orphansOnNoSheet", "In the index, on no P&ID"),
    orphanLine("orphansNotInIndex", "On a P&ID, not in the index"),
    orphanLine("orphansNamed", "Named elsewhere, not in the index"),
    orphanLine("machinesOnNoSheet", "Machines on no P&ID"),
    // The machines the drawings are judged by, as they are in P4 until the phase is
    // submitted, and from then on as they were.
    {
      key: MACHINES,
      label: "Machines of the line",
      type: "table",
      inherited: { tool: EQUIPMENT_SCHEDULE, field: EQUIPMENT },
      systemFilled: true,
      hidden: true,
      columns: [
        { key: "id", label: "Tag ID", type: "text" },
        { key: "name", label: "Equipment Name", type: "text" },
      ],
    },
  ],
})
