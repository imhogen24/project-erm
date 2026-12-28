import { defineTool } from "@imhogen/engine/tools/define-tool"

import { LAYOUT_TRADE_OFF } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { criteria, LAYOUTS, layoutsTable, moves } from "./layout-tables"

const ofMoves = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Move totals",
})

const ofCriteria = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Criteria totals",
})

// P6.2: three layouts, compared on how far material travels and on weighted scores. The
// rules and the winner are in lib/layout-trade-off.ts.
export const layoutTradeOff = defineTool({
  id: LAYOUT_TRADE_OFF,
  name: "Layout Trade-Off",
  workbook: "03F",
  tier: "both",
  fields: [
    layoutsTable,
    moves.field,
    lastNumber("lastMove"),
    ofMoves(moves.count.key, moves.count.label),
    ...LAYOUTS.map(({ layout, distance }) =>
      ofMoves(`${distance}Moment`, `Flow moment of ${layout}`)
    ),
    ofMoves("lowestMoment", "Lowest flow moment"),
    criteria.field,
    lastNumber("lastCriterion"),
    ofCriteria(criteria.count.key, criteria.count.label),
    ...LAYOUTS.map(({ layout, score }) =>
      ofCriteria(`${score}Weighted`, `Weighted score of ${layout}`)
    ),
    ofCriteria("winningLayout", "Winning layout"),
    {
      key: "layoutDrawing",
      label: "Scaled facility layout CAD drawing",
      type: "drawing",
      required: true,
    },
  ],
})
