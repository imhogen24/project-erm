import { and, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { toolRecords, type JsonObject } from "@/db/schema"
import {
  INCOMING_INSPECTION,
  inspectionRows,
  keptLines,
  owedLines,
  receivedRows,
  type DeliveryLine,
} from "@/lib/incoming-inspection"
import { PURCHASE_ORDER } from "@/lib/purchase-order"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { tableRows } from "@imhogen/engine/records/sourced-rows"
import type { ShownRecord } from "@/server/records/system-values"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

const text = z.string().trim().catch("")

const quantity = z.number().finite().optional().catch(undefined)

const signedAt = z
  .object({ signedAt: z.string() })
  .transform((value) => value.signedAt)
  .optional()
  .catch(undefined)

// The project's locked records of a tool raised for the category, oldest
// first, but for the record `except`.
async function lockedFor(
  database: Reader,
  projectId: string,
  toolId: string,
  category: string,
  except?: string
): Promise<{ cycle: number; payload: JsonObject }[]> {
  const records = await database
    .select({
      id: toolRecords.id,
      cycle: toolRecords.cycle,
      payload: toolRecords.payload,
    })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        eq(toolRecords.state, "locked"),
        ...(except ? [ne(toolRecords.id, except)] : [])
      )
    )

  return records
    .filter((record) => text.parse(record.payload.category) === category)
    .sort((a, b) => a.cycle - b.cycle)
}

// The category's sent order (its locked D7.5) and what it still owes: its
// lines less what the category's other locked deliveries passed.
async function orderOwing(
  database: Reader,
  projectId: string,
  category: string,
  except?: string
): Promise<{ order: JsonObject | undefined; owed: DeliveryLine[] }> {
  const [[order], delivered] = await Promise.all([
    lockedFor(database, projectId, PURCHASE_ORDER, category),
    lockedFor(database, projectId, INCOMING_INSPECTION, category, except),
  ])

  return {
    order: order?.payload,
    owed: order
      ? owedLines(
          tableRows.parse(order.payload.lines),
          delivered.map((each) => each.payload)
        )
      : [],
  }
}

// Where a new delivery starts: one 2.0 row per line its order still owes,
// keyed by the order's line number. Nothing once the order is complete,
// so a delivery locked in full starts no follow-up.
export async function incomingInspectionStart(
  database: Reader,
  projectId: string,
  category: string
): Promise<JsonObject> {
  const { owed } = await orderOwing(database, projectId, category)

  return owed.length === 0 ? {} : { items: owed.map(({ sn }) => ({ sn })) }
}

// The lines the delivery covers: as its 2.0 rows were submitted, or, until
// then, what its order still owes after the category's other deliveries.
async function linesOf(
  database: Reader,
  projectId: string,
  payload: JsonObject,
  recordId: string | undefined
): Promise<{ order: JsonObject | undefined; lines: DeliveryLine[] }> {
  const kept = keptLines(payload)

  const { order, owed } = await orderOwing(
    database,
    projectId,
    text.parse(payload.category),
    recordId
  )

  return { order, lines: kept ?? owed }
}

// What D7.6 shows that the system fills: the project's QA Officer, the
// order's number, one row of each 2.0 table per line the delivery covers,
// and the day QA signed.
export async function incomingInspectionValues(
  database: Reader,
  projectId: string,
  record: ShownRecord
): Promise<JsonObject> {
  const payload = record?.payload ?? {}

  const started =
    record && record.state !== "notStarted" ? record.id : undefined

  const [qa, { order, lines }] = await Promise.all([
    holderOf(database, projectId, "QA"),
    linesOf(database, projectId, payload, started),
  ])

  const signed = signedAt.parse(payload.qaSignature)

  return {
    category: text.parse(payload.category),
    receivingQa: qa,
    poNumber: text.parse(order?.poNumber),
    items: receivedRows(lines, payload.items),
    inspection: inspectionRows(lines, payload.inspection),
    ...(signed && { signedDate: signed.slice(0, 10) }),
  }
}

// What submitting D7.6 stores: the 2.0 rows with the lines they cover, so
// the delivery keeps what it was checked against, and the day it was
// received. Refused while the order owes nothing or a line has no Qty
// Received of 0 or more.
export async function incomingInspectionOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const { owed } = await orderOwing(
    database,
    projectId,
    text.parse(payload.category)
  )

  const items = receivedRows(owed, payload.items)

  const errors: FieldError[] =
    owed.length === 0
      ? [{ field: "items", message: "The order owes nothing to receive" }]
      : items.flatMap((row, index) => {
          const received = quantity.parse(row.qtyReceived)

          return received === undefined || received < 0
            ? [
                {
                  field: "items",
                  row: index,
                  column: "qtyReceived",
                  message: `${text.parse(row.sn)}: Give how many came, 0 or more`,
                },
              ]
            : []
        })

  return {
    values: { items, dateReceived: new Date().toISOString().slice(0, 10) },
    errors,
  }
}
