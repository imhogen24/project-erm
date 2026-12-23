import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { people, toolRecords, type JsonObject } from "@/db/schema"
import {
  amountOf,
  computedCells,
} from "@imhogen/engine/fields/computed-columns"
import { ghs } from "@/lib/cost-estimation"
import {
  PURCHASE_ORDER,
  orderSums,
  overQuoteText,
  partNumberOf,
} from "@/lib/purchase-order"
import {
  DELIVERY_LOCATION,
  REQUEST_FOR_QUOTATION,
} from "@/lib/request-for-quotation"
import { VENDOR_SELECTION } from "@/lib/vendor-selection"
import type { Transaction } from "@imhogen/engine/audit"
import { tableRows } from "@imhogen/engine/records/sourced-rows"
import type { ShownRecord } from "@/server/records/system-values"
import type { FieldError } from "@imhogen/engine/records/validate"
import { tools } from "@imhogen/engine/tools/registry"

type Reader = Pick<Transaction, "select">

const text = z.string().trim().catch("")

const quantity = z.number().finite().optional().catch(undefined)

const signedAt = z
  .object({ signedAt: z.string() })
  .transform((value) => value.signedAt)
  .optional()
  .catch(undefined)

const signatures = z
  .object({ foSignature: signedAt, dispatchSignature: signedAt })
  .catch({ foSignature: undefined, dispatchSignature: undefined })

// The selected vendor of the category's locked D7.4 comparison: its name,
// its 2.0 row and the locked D7.3 RFQ that row was read from. Undefined
// while the category has no locked comparison.
type Selection = {
  vendor: string
  row: JsonObject
  rfq: JsonObject | undefined
}

async function lockedOf(
  database: Reader,
  projectId: string,
  toolId: string,
  category: string
): Promise<JsonObject[]> {
  const records = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        eq(toolRecords.state, "locked")
      )
    )

  return records.flatMap(({ payload }) =>
    text.parse(payload.category) === category ? [payload] : []
  )
}

async function selectionOf(
  database: Reader,
  projectId: string,
  category: string
): Promise<Selection | undefined> {
  const [[comparison], rfqs] = await Promise.all([
    lockedOf(database, projectId, VENDOR_SELECTION, category),
    lockedOf(database, projectId, REQUEST_FOR_QUOTATION, category),
  ])

  if (!comparison) {
    return undefined
  }

  const byNumber = new Map(rfqs.map((rfq) => [text.parse(rfq.rfqNumber), rfq]))

  const vendor = text.parse(comparison.selectedVendor)

  // 2.0 keeps each row's vendor as submitted; an older row without one
  // takes its RFQ's.
  const vendorOf = (row: JsonObject) =>
    text.parse(row.vendorName) ||
    text.parse(byNumber.get(text.parse(row.rfqNumber))?.vendorName)

  const row = tableRows
    .parse(comparison.vendors)
    .find((entry) => vendorOf(entry) === vendor)

  return row
    ? { vendor, row, rfq: byNumber.get(text.parse(row.rfqNumber)) }
    : undefined
}

// Where a new order starts, from its category's locked D7.4: the selected
// vendor's name and the payment terms it quoted, and its RFQ's delivery
// location and items, each with its D7.1 part number and the unit price
// left for the PO.
export async function purchaseOrderStart(
  database: Reader,
  projectId: string,
  category: string
): Promise<JsonObject> {
  const selection = await selectionOf(database, projectId, category)

  if (!selection) {
    return {}
  }

  const { vendor, row, rfq } = selection

  const lines = tableRows.parse(rfq?.items).map((item) => {
    const count = quantity.parse(item.quantity)

    return {
      description: text.parse(item.description),
      partNumber: partNumberOf(text.parse(item.part)),
      ...(count !== undefined && { quantity: count }),
      uom: text.parse(item.uom),
    }
  })

  return {
    vendorName: vendor,
    deliveryAddress: text.parse(rfq?.deliveryLocation) || DELIVERY_LOCATION,
    paymentTerms: text.parse(row.paymentTerms),
    lines,
  }
}

// The Total Quoted Price D7.4 approved for the order's vendor, which the
// Grand Total may not go over.
async function approvedQuoteOf(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<number | undefined> {
  const selection = await selectionOf(
    database,
    projectId,
    text.parse(payload.category)
  )

  return amountOf(selection?.row.totalPrice)
}

// Day and time in Ghana, which keeps UTC, such as 2027-06-02 14:30.
const dayAndTime = (at: string) => at.slice(0, 16).replace("T", " ")

// What D7.5 shows that the system fills: the PO who submitted it, or the
// one writing it until then; the day the FO signed; the totals; the quote
// D7.4 approved and how far the Grand Total goes over it; and when the PO
// confirmed it was sent.
export async function purchaseOrderValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  writer: string | undefined
): Promise<JsonObject> {
  const payload = record?.payload ?? {}
  const started = record && record.state !== "notStarted" ? record.id : null

  const [quoted, [saved]] = await Promise.all([
    approvedQuoteOf(database, projectId, payload),
    started
      ? database
          .select({ submitter: people.name })
          .from(toolRecords)
          .leftJoin(people, eq(people.id, toolRecords.submittedBy))
          .where(eq(toolRecords.id, started))
      : [],
  ])

  const { subtotal, total } = orderSums(payload)
  const signed = signatures.parse(payload)

  return {
    issuedBy: saved?.submitter ?? writer ?? null,
    subtotal: ghs(subtotal),
    grandTotal: ghs(total),
    approvedQuote: quoted === undefined ? null : ghs(quoted),
    overQuote: overQuoteText(total, quoted),
    ...(signed.foSignature && { dateIssued: signed.foSignature.slice(0, 10) }),
    ...(signed.dispatchSignature && {
      dispatchTime: dayAndTime(signed.dispatchSignature),
    }),
  }
}

// What submitting D7.5 stores, worked out again from the lines as saved:
// each line's total, the Subtotal, the VAT/Tax and the Grand Total.
// Refused while the order names another vendor than D7.4's, the Grand
// Total is over the quote D7.4 approved, or the VAT/Tax is negative.
export async function purchaseOrderOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const fields = tools.getTool(PURCHASE_ORDER)?.fields ?? []

  const selection = await selectionOf(
    database,
    projectId,
    text.parse(payload.category)
  )

  const quoted = amountOf(selection?.row.totalPrice)
  const sums = orderSums(payload)

  // The order goes only to the vendor D7.4 picked, for no more than it
  // quoted, and carries no negative VAT/Tax.
  const vendorErrors: FieldError[] =
    selection && text.parse(payload.vendorName) !== selection.vendor
      ? [
          {
            field: "vendorName",
            message: `The order goes to ${selection.vendor}, the vendor D7.4 selected`,
          },
        ]
      : []

  const vatErrors: FieldError[] =
    (amountOf(payload.vat) ?? 0) < 0
      ? [{ field: "vat", message: "VAT/Tax cannot be negative" }]
      : []

  const quoteErrors: FieldError[] =
    quoted === undefined
      ? [
          {
            field: "lines",
            message: "D7.4 has no approved quote for this vendor",
          },
        ]
      : sums.total > quoted
        ? [
            {
              field: "lines",
              message: `The Grand Total, ${ghs(sums.total)}, is over the ${ghs(quoted)} quote D7.4 approved`,
            },
          ]
        : []

  return {
    values: {
      ...computedCells(fields, payload, "stored"),
      subtotal: ghs(sums.subtotal),
      vat: sums.vat,
      grandTotal: ghs(sums.total),
    },
    errors: [...vendorErrors, ...quoteErrors, ...vatErrors],
  }
}
