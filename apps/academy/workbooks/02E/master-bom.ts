import { defineTool } from "@imhogen/engine/tools/define-tool"

import { FEA_RESULTS, MASTER_BOM } from "@/lib/tool-id"
import { hotspotsTable } from "@/workbooks/02D/tables"

import { lastNumber, total, totalInWords } from "../totals"
import { changesTable, partsTable } from "./tables"

const ofParts = { section: "Parts totals" }

const ofChanges = { section: "Simulation changes totals" }

// P6.1: every part of the machine with its material, mass and cost, checked
// against the project's budget cap and maximum dry mass, plus the simulation
// changes carried over from P4. The hotspots table of 02D-P4.3 is inherited
// hidden so it follows drafts live and freezes on submission.
export const masterBom = defineTool({
  id: MASTER_BOM,
  name: "Master BOM",
  workbook: "02E",
  tier: "both",
  fields: [
    {
      key: "hotspots",
      label: "Hotspots",
      type: "table",
      inherited: { tool: FEA_RESULTS, field: hotspotsTable.key },
      hidden: true,
      columns: [{ key: "id", label: "Opt ID", type: "text" }],
    },
    partsTable,
    lastNumber("lastPart"),
    { ...total("partsCount", "Parts"), ...ofParts },
    { ...total("madeCount", "Made"), ...ofParts },
    { ...total("boughtCount", "Bought"), ...ofParts },
    { ...total("piecesCount", "Pieces"), ...ofParts },
    { ...totalInWords("totalMass", "Total mass"), ...ofParts },
    { ...totalInWords("maxDryMass", "Maximum dry mass"), ...ofParts },
    {
      ...totalInWords("massLeft", "Mass left"),
      ...ofParts,
      warns: { endsWith: " over" },
    },
    { ...totalInWords("madeCost", "Cost of made parts"), ...ofParts },
    { ...totalInWords("boughtCost", "Cost of bought parts"), ...ofParts },
    { ...totalInWords("totalCost", "Total cost"), ...ofParts },
    { ...totalInWords("budgetCap", "Budget cap"), ...ofParts },
    {
      ...totalInWords("budgetLeft", "Left in the budget"),
      ...ofParts,
      warns: { endsWith: " over" },
    },
    changesTable,
    {
      ...totalInWords("changesInPartsList", "Changes in the parts list"),
      ...ofChanges,
    },
  ],
})
