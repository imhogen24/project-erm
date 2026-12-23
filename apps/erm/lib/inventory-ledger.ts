import { z } from "zod"

import type { JsonObject, JsonValue } from "@/db/schema"
import { serialOf } from "@imhogen/engine/fields/fixed-rows"
import { ORDER_NUMBERING, owedLines, passedOn } from "@/lib/incoming-inspection"

// D7.7, Updated Inventory Ledger & Handover: the last tool of Workbook 7.
// Once every category's order has a locked delivery, the IO puts the passed
// stock in bins, lists what is still owed, answers 4.0 Yes and signs. The
// LO approves, which locks it and hands the project to fabrication.
export const INVENTORY_LEDGER = "D7.7"

// 1.0's Current Project Phase: procurement until the LO approves D7.7,
// then the handover to fabrication.
export const PROCUREMENT_PHASE = "Procurement"

export const HANDOVER_PHASE = "Handover to Fabrication"

// What is allocated and owed is worked out to thousandths of a unit.
const QUANTITY_PLACES = 1000

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z.string().trim().catch("")

function rowsOf(value: JsonValue | undefined): JsonObject[] {
  // SAFETY: z.json() parses to JSON values, which is what a JsonObject holds.
  return rows.parse(value) as JsonObject[]
}

function rounded(value: number) {
  return Math.round(value * QUANTITY_PLACES) / QUANTITY_PLACES
}

// One category's sent order (its locked D7.5) and its locked deliveries
// (D7.6), oldest first.
export type CategoryStock = {
  order: JsonObject
  deliveries: readonly JsonObject[]
}

// Where 2.0 and 3.0 start: per order line, in the order the categories
// were bought, a stock row for what its locked deliveries passed, and a
// shortage row for what is still owed on it. Each row copies the line's
// description, part number and unit, which the IO can change.
export type LedgerStart = { stock: JsonObject[]; shortages: JsonObject[] }

export function ledgerStart(categories: readonly CategoryStock[]): LedgerStart {
  const stock = categories.flatMap(({ order, deliveries }) => {
    const passed = deliveries.map(passedOn)

    return rowsOf(order.lines).flatMap((line, index) => {
      const sn = serialOf(ORDER_NUMBERING, index)

      const allocated = rounded(
        passed.reduce((sum, each) => sum + (each.get(sn) ?? 0), 0)
      )

      return allocated > 0
        ? [
            {
              description: text.parse(line.description),
              partNumber: text.parse(line.partNumber),
              qtyAllocated: allocated,
              unit: text.parse(line.uom),
            },
          ]
        : []
    })
  })

  const shortages = categories.flatMap(({ order, deliveries }) => {
    const lines = rowsOf(order.lines)

    const bySn = new Map(
      lines.map((line, index) => [serialOf(ORDER_NUMBERING, index), line])
    )

    return owedLines(lines, deliveries).map((owed) => ({
      description: owed.description,
      partNumber: text.parse(bySn.get(owed.sn)?.partNumber),
      qtyMissing: owed.owed,
    }))
  })

  return { stock, shortages }
}
