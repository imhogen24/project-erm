import type { Transaction } from "@imhogen/engine/audit"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { RecordNotEditableError } from "@imhogen/engine/records/record-errors"
import { and, eq, ne } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { ITEMS_WITH_DATA, RUNS, rowsWithData } from "@/lib/test-data"
import { DOE_PLAN, RAW_TEST_DATA } from "@/lib/tool-id"

type Screen = { projectId: string; toolId: string }

// What P6.1 holds before a save. Undefined for every other screen, and before its first.
export async function planBefore(
  transaction: Transaction,
  { projectId, toolId }: Screen
): Promise<JsonObject | undefined> {
  return toolId === DOE_PLAN
    ? payloadOf(transaction, projectId, DOE_PLAN)
    : undefined
}

async function payloadOf(
  transaction: Transaction,
  projectId: string,
  toolId: string
) {
  const [record] = await transaction
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        ne(toolRecords.state, "void")
      )
    )

  return record?.payload
}

// Refuses a save of P6.1 that took away a row with test data, so none is lost through the
// plan. It runs after the save in the same transaction, while the phase is held, so no
// data can be typed meanwhile and nothing of a refused save stays.
export async function refuseRemovedRows(
  transaction: Transaction,
  { projectId }: Screen,
  before: JsonObject | undefined,
  after: JsonObject
): Promise<void> {
  const removed = (key: string) => {
    const left = new Set(tableOf(after, key).map(({ id }) => id))

    return tableOf(before, key).flatMap(({ id }) =>
      left.has(id) ? [] : [String(id)]
    )
  }

  const goneRuns = removed(RUNS)

  const goneItems = ITEMS_WITH_DATA.flatMap(removed)

  if (goneRuns.length === 0 && goneItems.length === 0) {
    return
  }

  const data = rowsWithData(
    await payloadOf(transaction, projectId, RAW_TEST_DATA)
  )

  const run = goneRuns.find((id) => data.runs.has(id))

  if (run) {
    throw new RecordNotEditableError(
      `${run} has test data. Keep it, and mark it Excluded on P6.3.`
    )
  }

  const item = goneItems.find((id) => data.items.has(id))

  if (item) {
    throw new RecordNotEditableError(
      `${item} has test data, so it cannot be removed.`
    )
  }
}
