import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import {
  amountOf,
  computedProduct,
} from "@imhogen/engine/fields/computed-columns"
import { ghs } from "@/lib/cost-estimation"

// D7.5, Approved Purchase Order: one per locked D7.4 comparison, started by
// the app when it locks, for its selected vendor. The PO prices the lines,
// the FO releases the funds and signs, and the PO confirms it was sent.
export const PURCHASE_ORDER = "D7.5"

// The running number every order takes, such as IMHO-PO26-001.
export const PURCHASE_ORDER_SEQUENCE = "po"

function cents(value: number) {
  return Math.round(value * 100) / 100
}

const lineRows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// The D7.1 part number of a part an RFQ item was picked from, such as
// RM-001 for "RM-001: Main Frame Tubing". The whole text when it has no
// description after it.
export function partNumberOf(picked: string): string {
  const at = picked.indexOf(": ")

  return (at === -1 ? picked : picked.slice(0, at)).trim()
}

// What the order adds up to.
export type OrderSums = { subtotal: number; vat: number; total: number }

// What the order adds up to: each line's quantity times its unit price, the
// VAT/Tax the PO types (none while it is empty), and the two together.
export function orderSums(values: JsonObject): OrderSums {
  // SAFETY: z.json() parses to JSON values, which is what a JsonObject holds.
  const rows = lineRows.parse(values.lines) as JsonObject[]

  const subtotal = cents(
    rows.reduce(
      (sum, row) => sum + (computedProduct(row.quantity, row.unitPrice) ?? 0),
      0
    )
  )

  const vat = amountOf(values.vat) ?? 0

  return { subtotal, vat, total: cents(subtotal + vat) }
}

// How far a Grand Total goes over the quote D7.4 approved, said for the
// form. Empty while it is within it, or while there is no quote to hold to.
export function overQuoteText(
  total: number,
  quoted: number | undefined
): string {
  return quoted === undefined || total <= quoted
    ? ""
    : `${ghs(cents(total - quoted))} over the approved quote, so it cannot be submitted`
}

// Subtotal, Grand Total and the quote check as the sheet shows them while
// it is typed, against the approved quote the record shows.
export function orderCells(values: JsonObject): JsonObject {
  const { subtotal, total } = orderSums(values)

  return {
    subtotal: ghs(subtotal),
    grandTotal: ghs(total),
    overQuote: overQuoteText(total, amountOf(values.approvedQuote)),
  }
}
