import { defineTool } from "@imhogen/engine/tools/define-tool"

import { DOE_PLAN } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import {
  derived,
  factors,
  hypotheses,
  LEVEL,
  LEVELS,
  measures,
  runs,
} from "./doe-tables"

const inRunTotals = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Run totals",
})

// P6.1: what the team will test, and what result would count as a success, before it
// tests. The supervisor approves it inside the open phase (server/test-plan/).
export const doePlan = defineTool({
  id: DOE_PLAN,
  name: "Hypothesis & DOE Plan",
  workbook: "04F",
  tier: "both",
  fields: [
    factors.field,
    lastNumber("lastFactor"),
    measures.field,
    lastNumber("lastMeasure"),
    derived.field,
    lastNumber("lastDerived"),
    hypotheses.field,
    lastNumber("lastHypothesis"),
    runs.field,
    lastNumber("lastRun"),
    {
      key: LEVELS,
      label: "Factor levels",
      type: "itemGrid",
      required: true,
      itemsFrom: {
        field: factors.field.key,
        column: "id",
        describedBy: "name",
      },
      itemName: "factor",
      rowName: { one: "run", many: "runs" },
      rows: {
        from: {
          field: runs.field.key,
          column: "id",
          shows: [{ key: "id", label: "Run ID" }],
        },
      },
      cells: [
        {
          key: LEVEL,
          label: "Level",
          type: "number",
          min: -1_000_000_000,
          max: 1_000_000_000,
          decimals: 6,
        },
      ],
    },
    inRunTotals("plannedRuns", "Planned runs"),
    inRunTotals("totalReplicates", "Total replicates"),
    inRunTotals("combinationsCovered", "Factor combinations covered"),
    inRunTotals("centerPoints", "Center points"),
  ],
})
