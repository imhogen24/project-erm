import { and, asc, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords, type JsonObject } from "@/db/schema"
import { INCOMING_INSPECTION } from "@/lib/incoming-inspection"
import {
  HANDOVER_PHASE,
  INVENTORY_LEDGER,
  PROCUREMENT_PHASE,
  ledgerStart,
  type CategoryStock,
} from "@/lib/inventory-ledger"
import { PROCUREMENT_LIST } from "@/lib/procurement-list"
import { PURCHASE_ORDER } from "@/lib/purchase-order"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf, lockedPayload } from "@imhogen/engine/records/project-reads"
import { recordRows } from "@imhogen/engine/records/record-rows"
import type { ShownRecord } from "@/server/records/system-values"

type Reader = Pick<Transaction, "select">

const text = z.string().trim().catch("")

const categories = z
  .object({
    categories: z
      .array(
        z
          .object({ category: z.string().trim().catch("") })
          .catch({ category: "" })
      )
      .catch([]),
  })
  .catch({ categories: [] })

const signedAt = z
  .object({ signedAt: z.string() })
  .transform((value) => value.signedAt)
  .optional()
  .catch(undefined)

const kept = z
  .object({
    inventoryOfficer: z.string().optional().catch(undefined),
    projectName: z.string().optional().catch(undefined),
  })
  .catch({})

// Each D7.2 category's sent order and its locked deliveries, in D7.2's
// order. A category with no sent order yet is left out.
async function stockByCategory(
  database: Reader,
  projectId: string
): Promise<CategoryStock[]> {
  const [list, records] = await Promise.all([
    lockedPayload(database, projectId, PROCUREMENT_LIST),
    database
      .select({ toolId: toolRecords.toolId, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          inArray(toolRecords.toolId, [PURCHASE_ORDER, INCOMING_INSPECTION]),
          eq(toolRecords.state, "locked")
        )
      )
      .orderBy(asc(toolRecords.cycle)),
  ])

  const named = [
    ...new Set(
      categories
        .parse(list)
        .categories.map((row) => row.category)
        .filter(Boolean)
    ),
  ]

  const of = (toolId: string, category: string) =>
    records.filter(
      (record) =>
        record.toolId === toolId &&
        text.parse(record.payload.category) === category
    )

  return named.flatMap((category) => {
    const [order] = of(PURCHASE_ORDER, category)

    return order
      ? [
          {
            order: order.payload,
            deliveries: of(INCOMING_INSPECTION, category).map(
              (each) => each.payload
            ),
          },
        ]
      : []
  })
}

// Where D7.7 starts before the IO saves anything: one 2.0 row per order
// line its locked deliveries passed, and one 3.0 row per line still owed.
export async function inventoryLedgerStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  return ledgerStart(await stockByCategory(database, projectId))
}

async function metadataOf(database: Reader, projectId: string) {
  const [[project], officer] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    holderOf(database, projectId, "IO"),
  ])

  return { inventoryOfficer: officer ?? "", projectName: project?.name ?? "" }
}

// The day the record was started, or today before it is.
async function startedOn(database: Reader, record: ShownRecord) {
  if (!record || record.state === "notStarted") {
    return new Date().toISOString().slice(0, 10)
  }

  const [row] = await database
    .select({ createdAt: toolRecords.createdAt })
    .from(toolRecords)
    .where(eq(toolRecords.id, record.id))

  return (row?.createdAt ?? new Date()).toISOString().slice(0, 10)
}

// What D7.7 shows that the system fills: the IO and the project's name,
// read live until the IO submits and kept from then on; the day it was
// started; the phase, handed to fabrication once the LO approves; one 1.0
// row per locked delivery, each with its report; and the day the IO
// signed.
export async function inventoryLedgerValues(
  database: Reader,
  projectId: string,
  record: ShownRecord
): Promise<JsonObject> {
  const payload = record?.payload ?? {}

  const stored = Object.fromEntries(
    Object.entries(kept.parse(payload)).filter(([, value]) => value)
  )

  const [metadata, allocationDate, inspections] = await Promise.all([
    metadataOf(database, projectId),
    startedOn(database, record),
    recordRows(database, projectId, INVENTORY_LEDGER, "inspections", payload),
  ])

  const signed = signedAt.parse(payload.ioSignature)

  return {
    ...metadata,
    ...stored,
    allocationDate,
    currentPhase:
      record?.state === "locked" ? HANDOVER_PHASE : PROCUREMENT_PHASE,
    inspections: inspections.map(({ row }) => row),
    ...(signed && { signedDate: signed.slice(0, 10) }),
  }
}

// Kept with the submitted copy, so a locked D7.7 keeps the IO who
// allocated the stock and the project's name then.
export async function inventoryLedgerOnSubmit(
  database: Reader,
  projectId: string
): Promise<{ values: JsonObject; errors: [] }> {
  return { values: await metadataOf(database, projectId), errors: [] }
}
