import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SOURCE_SCREENING } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { funnelTable } from "./funnel-table"
import { DROPPED } from "./record-counts"
import { sources } from "./source-table"

// P3.2: the sources looked at closely, which were kept, and the records counted down from
// the first search to the last source.
export const sourceScreening = defineTool({
  id: SOURCE_SCREENING,
  name: "Source Screening Log",
  workbook: "04C",
  tier: "both",
  fields: [
    ...registerFields(sources, "lastSource", "Source screening totals"),
    {
      key: DROPPED,
      label: "Dropped by title or abstract, not listed above",
      type: "number",
      required: true,
      section: "Title and abstract screen",
    },
    funnelTable,
    {
      ...totalInWords("unaccounted", "Records not accounted for"),
      section: "Screening funnel totals",
    },
  ],
})
