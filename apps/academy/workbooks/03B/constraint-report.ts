import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CONSTRAINT_REPORT } from "@/lib/tool-id"
import { count, lastGiven } from "@/workbooks/process-parts"

import { actionsTable, summaryColumns, summaryRows } from "./toc-columns"

// P2.4: sums up the capacity and bottleneck phase and routes each finding into P6, a
// custom machine project (AC-PD), or an immediate quick-win.
export const constraintReport = defineTool({
  id: CONSTRAINT_REPORT,
  name: "Constraint Report",
  workbook: "03B",
  tier: "both",
  fields: [
    {
      key: "summary",
      label: "Capacity & bottleneck executive summary",
      type: "table",
      readOnly: true,
      fixedRows: summaryRows,
      columns: summaryColumns,
    },
    actionsTable,
    lastGiven("lastAction"),
    count("findingsCovered", "Findings with an action"),
    count("customMachines", "Custom machines"),
  ],
})
