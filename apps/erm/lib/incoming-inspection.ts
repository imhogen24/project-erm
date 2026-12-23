import { z } from "zod"

import type { JsonObject, JsonValue } from "@/db/schema"
import { serialOf } from "@imhogen/engine/fields/fixed-rows"
import { YES } from "@/lib/procurement-list"

// D7.6, Incoming Inspection Report: one per delivery against a D7.5 order.
// The app starts the first when the order is sent and a follow-up for what
// is still owed whenever a delivery locks short. The IO logs what arrived,
// the QA Officer inspects each item and signs, which locks it.
export const INCOMING_INSPECTION = "D7.6"

export const PASS = "PASS"

export const REJECT = "REJECT"

export const qaStatuses = [PASS, REJECT]

export const conditions = ["Good", "Damaged Packaging", "Damaged Item"]

// The order's 2.0 numbering, which each delivery line keeps, so a
// follow-up's 2.2 is the order's 2.2.
export const ORDER_NUMBERING = "2"

// What is owed is worked out to thousandths of a unit.
const QUANTITY_PLACES = 1000

// One line a delivery covers: the order's line number, what it is and how
// many of it are still owed on this delivery.
export type DeliveryLine = { sn: string; description: string; owed: number }

// A field the QA Officer must answer differently, as the form names it.
export type InspectionProblem = {
  field: string
  message: string
  row?: number
  column?: string
}

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z.string().trim().catch("")

const count = z.number().finite().optional().catch(undefined)

function rowsOf(value: JsonValue | undefined): JsonObject[] {
  // SAFETY: z.json() parses to JSON values, which is what a JsonObject holds.
  return rows.parse(value) as JsonObject[]
}

function bySn(value: JsonValue | undefined): Map<string, JsonObject> {
  return new Map(rowsOf(value).map((row) => [text.parse(row.sn), row]))
}

// How many of each order line a locked delivery passed, by line number:
// what it received of a line QA passed, none of one it rejected.
export function passedOn(delivery: JsonObject): Map<string, number> {
  const inspection = bySn(delivery.inspection)

  return new Map(
    rowsOf(delivery.items).map((row) => {
      const sn = text.parse(row.sn)
      const passed = text.parse(inspection.get(sn)?.qaStatus) === PASS

      return [sn, passed ? Math.max(0, count.parse(row.qtyReceived) ?? 0) : 0]
    })
  )
}

// What is still owed on an order: each of its D7.5 lines, numbered as the
// order numbers them, less what the locked deliveries passed, leaving out
// a line passed in full. Empty once the order is complete.
export function owedLines(
  orderLines: readonly JsonObject[],
  delivered: readonly JsonObject[]
): DeliveryLine[] {
  const passed = delivered.map(passedOn)

  return orderLines.flatMap((line, index) => {
    const sn = serialOf(ORDER_NUMBERING, index)
    const ordered = count.parse(line.quantity) ?? 0

    // Rounded to thousandths, so fractions passed in parts, such as 0.1
    // and 0.7 m of 0.8 m, leave nothing owed.
    const owed =
      Math.round(
        (ordered - passed.reduce((sum, each) => sum + (each.get(sn) ?? 0), 0)) *
          QUANTITY_PLACES
      ) / QUANTITY_PLACES

    return owed > 0
      ? [{ sn, description: text.parse(line.description), owed }]
      : []
  })
}

// The delivery's 2.0 rows as the IO's table shows them: one per line it
// covers, with what the IO typed under its number.
export function receivedRows(
  lines: readonly DeliveryLine[],
  saved: JsonValue | undefined
): JsonObject[] {
  const typed = bySn(saved)

  return lines.map((line) => ({
    ...typed.get(line.sn),
    sn: line.sn,
    description: line.description,
    qtyOrdered: line.owed,
  }))
}

// The QA Officer's rows beside them: one per line, with what QA chose
// under its number.
export function inspectionRows(
  lines: readonly DeliveryLine[],
  saved: JsonValue | undefined
): JsonObject[] {
  const chosen = bySn(saved)

  return lines.map((line) => ({
    ...chosen.get(line.sn),
    sn: line.sn,
    description: line.description,
  }))
}

// The lines a submitted delivery keeps with it, read back from its 2.0
// rows as submitted. Undefined while they do not hold the owed quantity,
// as before the IO submits.
export function keptLines(payload: JsonObject): DeliveryLine[] | undefined {
  const items = rowsOf(payload.items)

  if (
    items.length === 0 ||
    items.some((row) => count.parse(row.qtyOrdered) === undefined)
  ) {
    return undefined
  }

  return items.map((row) => ({
    sn: text.parse(row.sn),
    description: text.parse(row.description),
    owed: count.parse(row.qtyOrdered) ?? 0,
  }))
}

// Whether the delivery leaves anything owed: a line received short, or
// one QA rejected.
export function isShort(payload: JsonObject): boolean {
  const inspection = bySn(payload.inspection)

  return rowsOf(payload.items).some((row) => {
    const received = count.parse(row.qtyReceived) ?? 0
    const ordered = count.parse(row.qtyOrdered) ?? 0

    return (
      received < ordered ||
      text.parse(inspection.get(text.parse(row.sn))?.qaStatus) === REJECT
    )
  })
}

const columnsNeeded = [
  ["visualCondition", "Choose the visual condition"],
  ["specMatch", "Say whether it matches the spec"],
  ["qaStatus", "Pass or reject it"],
] as const

// What stops the QA Officer signing: an item received with its condition,
// spec match or status left open, a rejection without its reason, 3.0
// answered No while anything is short or rejected, or the vendor not yet
// told about it.
export function inspectionProblems(payload: JsonObject): InspectionProblem[] {
  const inspection = rowsOf(payload.inspection)
  const chosen = bySn(payload.inspection)

  const rowErrors = rowsOf(payload.items).flatMap((row) => {
    const sn = text.parse(row.sn)

    if ((count.parse(row.qtyReceived) ?? 0) <= 0) {
      return []
    }

    const answer = chosen.get(sn) ?? {}
    const at = inspection.findIndex((each) => text.parse(each.sn) === sn)
    const place = at === -1 ? {} : { row: at }

    const unanswered = columnsNeeded.flatMap(([column, message]) =>
      text.parse(answer[column]) === ""
        ? [
            {
              field: "inspection",
              column,
              message: `${sn}: ${message}`,
              ...place,
            },
          ]
        : []
    )

    const reason =
      text.parse(answer.qaStatus) === REJECT && text.parse(answer.notes) === ""
        ? [
            {
              field: "inspection",
              column: "notes",
              message: `${sn}: Give the reason for rejecting it`,
              ...place,
            },
          ]
        : []

    return [...unanswered, ...reason]
  })

  if (!isShort(payload)) {
    return rowErrors
  }

  const discrepancy =
    text.parse(payload.discrepancy) === YES
      ? []
      : [
          {
            field: "discrepancy",
            message: "Answer Yes: an item was received short or rejected",
          },
        ]

  const vendor =
    text.parse(payload.vendorNotified) === YES
      ? []
      : [
          {
            field: "vendorNotified",
            message:
              "Answer Yes once the vendor is told to replace what is short or rejected",
          },
        ]

  return [...rowErrors, ...discrepancy, ...vendor]
}
