import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SCOPE_AND_SIPOC } from "@/lib/tool-id"
import { count, growingTable, lastGiven } from "@/workbooks/process-parts"

import {
  boundaryColumns,
  boundaryRows,
  LEAST_STAGES,
  LEAST_STAKEHOLDERS,
  sipocColumns,
  stakeholderColumns,
} from "./columns"

// P1.1: where the studied process starts and ends, who knows about it, and its
// main stages from supplier to customer.
export const scopeAndSipoc = defineTool({
  id: SCOPE_AND_SIPOC,
  name: "Scope & SIPOC",
  workbook: "03A",
  tier: "both",
  fields: [
    {
      key: "boundaries",
      label: "Process boundary & assessment objectives",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: boundaryRows.map((row) => ({ ...row })),
      columns: boundaryColumns,
    },
    growingTable(
      "stakeholders",
      "Stakeholder authority map",
      LEAST_STAKEHOLDERS,
      stakeholderColumns
    ),
    lastGiven("lastStakeholder"),
    growingTable("sipoc", "SIPOC process overview", LEAST_STAGES, sipocColumns),
    lastGiven("lastStage"),
    count("boundariesConfirmed", "Boundaries confirmed"),
    count("stakeholdersInterviewed", "Stakeholders interviewed"),
    count("stagesVerified", "SIPOC stages verified"),
    {
      key: "boundaryDiagram",
      label: "SIPOC & facility boundary diagram",
      type: "drawing",
      required: true,
    },
  ],
})
