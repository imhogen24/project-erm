import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { SPACE_SLP } from "@/lib/tool-id"

import { keptId, longText, register, text, workedOut } from "../settled-tables"
import { positiveNumber, shortResult, ZONES } from "./space-tables"

// The tables of P6.2 Layout Trade-Off as data, which the screen, its rules and the checks
// read (lib/layout-trade-off.ts).

export const LEAST_MOVES = 5

export const LEAST_CRITERIA = 5

export const ANOTHER_ZONE = "Another zone"

export const OUTSIDE = "Outside"

// The three layouts, with their columns in the two tables under them.
export const LAYOUTS = [
  { layout: "Layout A", distance: "distanceA", score: "scoreA" },
  { layout: "Layout B", distance: "distanceB", score: "scoreB" },
  { layout: "Layout C", distance: "distanceC", score: "scoreC" },
] as const

export const layoutsTable: TableField = {
  key: "layouts",
  label: "Layouts compared",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: LAYOUTS.map(({ layout }) => ({ layout })),
  columns: [
    { key: "layout", label: "Layout", type: "text" },
    text("name", "Name"),
    longText("description", "Description"),
  ],
}

const zonePick = (key: string, label: string) => ({
  key,
  label,
  type: "select" as const,
  options: [],
  optionsFrom: [
    { tool: SPACE_SLP, field: ZONES, column: "id", describedBy: "name" },
  ],
  storesId: true as const,
})

export const moves = register({
  key: "moves",
  label: "From-to material handling distance & flow moment matrix",
  least: LEAST_MOVES,
  plural: "moves",
  settledWhen: {},
  count: { key: "massMoved", label: "Mass moved" },
  columns: [
    keptId("Move ID", "MOV-", "lastMove"),
    text("material", "Material"),
    { ...zonePick("fromZone", "From Zone"), required: true },
    {
      key: "goesTo",
      label: "Goes To",
      type: "select",
      options: [ANOTHER_ZONE, OUTSIDE],
      startsAs: ANOTHER_ZONE,
      required: true,
    },
    {
      ...zonePick("toZone", "To Zone"),
      usedWhen: { column: "goesTo", is: [ANOTHER_ZONE] },
    },
    positiveNumber("mass", "Mass Flow (kg/hr)"),
    positiveNumber("distanceA", "Dist A (m)"),
    positiveNumber("distanceB", "Dist B (m)"),
    positiveNumber("distanceC", "Dist C (m)"),
    shortResult("bestMoment", "Best Moment (kg·m/hr)"),
    workedOut("shortestPath", "Shortest Path"),
  ],
})

export const MOVES = moves.field.key

// From 1 to 5, which lib/layout-trade-off.ts holds it to.
const score = (key: string, label: string): Column => ({
  key,
  label,
  type: "number",
  required: true,
})

export const criteria = register({
  key: "criteria",
  label: "Weighted layout alternative trade-off matrix",
  least: LEAST_CRITERIA,
  plural: "criteria",
  settledWhen: {},
  count: { key: "totalWeight", label: "Total weight" },
  columns: [
    keptId("Crit ID", "CRT-", "lastCriterion"),
    text("criterion", "Evaluation Criterion"),
    {
      key: "weight",
      label: "Weight (%)",
      type: "percentage",
      required: true,
    },
    score("scoreA", "Score A (1-5)"),
    score("scoreB", "Score B (1-5)"),
    score("scoreC", "Score C (1-5)"),
    longText("rationale", "Trade-Off Rationale"),
  ],
})

export const CRITERIA = criteria.field.key
