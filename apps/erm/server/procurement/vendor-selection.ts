import { eq } from "drizzle-orm"
import { z } from "zod"

import { people, toolRecords, type JsonObject } from "@/db/schema"
import { ghs } from "@/lib/cost-estimation"
import {
  MINIMUM_QUOTES,
  THREE_QUOTES_ABOVE,
  VENDOR_SELECTION,
  quotesShort,
} from "@/lib/vendor-selection"
import type { Transaction } from "@imhogen/engine/audit"
import { recordRows } from "@imhogen/engine/records/record-rows"
import { sourcedRows, tableRows } from "@imhogen/engine/records/sourced-rows"
import type { ShownRecord } from "@/server/records/system-values"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

// What the chosen vendor's row holds in 2.0's Selected column.
const PICKED = "Yes"

const text = z.string().trim().catch("")

const price = z.number().finite().optional().catch(undefined)

const answers = z
  .object({
    selectedVendor: text,
    heSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({ selectedVendor: "", heSignature: undefined })

// Where a new comparison starts: its target item, the category it was raised
// for, which the PO may change.
export function vendorSelectionStart(category: string): JsonObject {
  return { targetItem: category }
}

// 2.0 as shown: while a draft, one row per locked RFQ of the category, its
// number and vendor read live, with the quote the PO typed under its
// number; once submitted, the rows as they were submitted, so an RFQ locked
// later never changes what the HE signs. The chosen vendor's row is marked.
async function shownVendors(
  database: Reader,
  projectId: string,
  payload: JsonObject,
  frozen = false
): Promise<JsonObject[]> {
  const saved = tableRows.parse(payload.vendors)

  const kept = new Set(saved.map((row) => text.parse(row.rfqNumber)))

  // Once submitted, only the RFQs it was submitted with.
  const live = (
    await recordRows(database, projectId, VENDOR_SELECTION, "vendors", payload)
  ).flatMap(({ row }) =>
    !frozen || kept.has(text.parse(row.rfqNumber)) ? [row] : []
  )

  const rows = sourcedRows(live, saved, "rfqNumber")

  const { selectedVendor } = answers.parse(payload)

  return rows.map((row) => ({
    ...row,
    selected:
      selectedVendor !== "" && text.parse(row.vendorName) === selectedVendor
        ? PICKED
        : "",
  }))
}

const plural = (count: number, noun: string) =>
  `${count} more ${noun}${count === 1 ? "" : "s"}`

// How many more vendors the comparison needs priced, said as the PO acts
// on it: RFQs to lock for vendors 2.0 does not have yet, then vendors
// already there to price. Empty when it needs none.
function shortNote(rows: readonly JsonObject[]): string {
  const quotes = rows.flatMap((row) => {
    const total = price.parse(row.totalPrice)

    return total === undefined
      ? []
      : [{ vendor: text.parse(row.vendorName), total }]
  })

  const short = quotesShort(quotes)

  if (short === 0) {
    return ""
  }

  const listed = new Set(rows.map((row) => text.parse(row.vendorName))).size
  const missing = Math.min(short, Math.max(0, MINIMUM_QUOTES - listed))
  const unpriced = short - missing

  const steps = [
    ...(missing > 0
      ? [`lock an RFQ to ${plural(missing, "vendor")} for this category`]
      : []),
    ...(unpriced > 0 ? [`price ${plural(unpriced, "vendor")} in 2.0`] : []),
  ]

  return `A quote is over ${ghs(THREE_QUOTES_ABOVE)}, so three vendors must be priced: ${steps.join(", then ")}`
}

// What D7.4 shows that the system fills: the PO who submitted it, or the one
// writing it until then; the day the record was started; 2.0's vendors from
// the category's locked RFQs; how many more quotes it needs; and the day the
// HE signed.
export async function vendorSelectionValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  writer: string | undefined,
  today = new Date()
): Promise<JsonObject> {
  const payload = record?.payload ?? {}
  const started = record && record.state !== "notStarted" ? record.id : null

  const [vendors, [saved]] = await Promise.all([
    shownVendors(
      database,
      projectId,
      payload,
      record?.state === "submitted" || record?.state === "locked"
    ),
    started
      ? database
          .select({ createdAt: toolRecords.createdAt, submitter: people.name })
          .from(toolRecords)
          .leftJoin(people, eq(people.id, toolRecords.submittedBy))
          .where(eq(toolRecords.id, started))
      : [],
  ])

  const signedAt = answers.parse(payload).heSignature?.signedAt

  return {
    procurementOfficer: saved?.submitter ?? writer ?? null,
    analysisDate: (saved?.createdAt ?? today).toISOString().slice(0, 10),
    vendors,
    quotesNeeded: shortNote(vendors),
    ...(signedAt && { signedDate: signedAt.slice(0, 10) }),
  }
}

// On submit, against the category's locked RFQs as they are now, which the
// submitted copy keeps as 2.0: refused while a vendor locked since the last
// save has no price or lead time, while a total over GHS 5,000 has fewer
// than three priced vendors, or while the vendor picked is not one of them.
export async function vendorSelectionOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const rows = await shownVendors(database, projectId, payload)

  const saved = new Set(
    tableRows.parse(payload.vendors).map((row) => text.parse(row.rfqNumber))
  )

  const unpriced = rows.flatMap((row, index): FieldError[] =>
    saved.has(text.parse(row.rfqNumber))
      ? []
      : (["totalPrice", "leadTime"] as const).flatMap((column) =>
          price.parse(row[column]) === undefined
            ? [{ field: "vendors", row: index, column, message: "Required" }]
            : []
        )
  )

  const short = shortNote(rows)

  const { selectedVendor } = answers.parse(payload)

  const names = rows.map((row) => text.parse(row.vendorName))

  const errors: FieldError[] = [
    ...(rows.length === 0
      ? [{ field: "vendors", message: "Lock an RFQ for this category first" }]
      : []),
    ...unpriced,
    ...(short === "" ? [] : [{ field: "vendors", message: short }]),
    ...(selectedVendor !== "" && !names.includes(selectedVendor)
      ? [
          {
            field: "selectedVendor",
            message: "Pick one of the vendors in 2.0",
          },
        ]
      : []),
  ]

  // The rows as submitted, vendors and all, are kept with the record.
  return { values: { vendors: rows }, errors }
}
