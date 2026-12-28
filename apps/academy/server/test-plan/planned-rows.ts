import type { Transaction } from "@imhogen/engine/audit"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { RecordNotEditableError } from "@imhogen/engine/records/record-errors"
import { and, eq, ne } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  gridsWithData,
  ITEMS_WITH_DATA,
  RUNS,
  rowsWithData,
} from "@/lib/test-data"
import { DOE_PLAN, RAW_TEST_DATA } from "@/lib/tool-id"

type Screen = { projectId: string; toolId: string }

// Makes the saves of P6.1 and P6.3 run one after the other, from before the first read to
// the end of the transaction. Holding the phase does not: two saves hold it together.
export async function holdPlan(
  transaction: Transaction,
  { projectId, toolId }: Screen
): Promise<void> {
  if (toolId !== DOE_PLAN && toolId !== RAW_TEST_DATA) {
    return
  }

  await transaction
    .select({ id: toolRecords.id })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, DOE_PLAN),
        ne(toolRecords.state, "void")
      )
    )
    .for("update")
}

// What P6.1 holds before a save. Undefined for every other screen, and before its first.
export async function planBefore(
  transaction: Transaction,
  { projectId, toolId }: Screen
): Promise<JsonObject | undefined> {
  return toolId === DOE_PLAN
    ? payloadOf(transaction, projectId, DOE_PLAN)
    : undefined
}

// The same of P6.3.
export async function dataBefore(
  transaction: Transaction,
  { projectId, toolId }: Screen
): Promise<JsonObject | undefined> {
  return toolId === RAW_TEST_DATA
    ? payloadOf(transaction, projectId, RAW_TEST_DATA)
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
// plan. It runs after the save in the same transaction, while the plan is held
// (`holdPlan`), so no data can be saved meanwhile and nothing of a refused save stays.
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

// Refuses a save of P6.3 with new data for a run, a factor or a measure that a teammate
// took off the plan meanwhile, so nothing typed is lost without a word. The save drops
// the answers of the two grids that the plan no longer has, so those are looked for in
// what was sent.
export async function refuseGoneRows(
  transaction: Transaction,
  { projectId }: Screen,
  before: JsonObject | undefined,
  { sent, saved }: { sent: JsonObject; saved: JsonObject }
): Promise<void> {
  const plan = await payloadOf(transaction, projectId, DOE_PLAN)
  const held = rowsWithData(before)
  const kept = rowsWithData(saved)
  const typed = gridsWithData(sent)

  const idsOf = (keys: readonly string[]) =>
    new Set(keys.flatMap((key) => tableOf(plan, key).map(({ id }) => id)))

  const goneFrom = (
    typed: ReadonlySet<string>,
    had: ReadonlySet<string>,
    planned: ReadonlySet<unknown>
  ) => [...typed].find((id) => !had.has(id) && !planned.has(id))

  const gone =
    goneFrom(kept.runs.union(typed.runs), held.runs, idsOf([RUNS])) ??
    goneFrom(typed.items, held.items, idsOf(ITEMS_WITH_DATA))

  if (gone !== undefined) {
    throw new RecordNotEditableError(
      `${gone} is no longer in the test plan. Reload the page.`
    )
  }
}
