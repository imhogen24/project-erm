import { changedLocks, hasLocks } from "@imhogen/engine/fields/locked-columns"
import type { Transaction } from "@imhogen/engine/audit"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { RecordNotEditableError } from "@imhogen/engine/records/record-errors"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, asc, eq, inArray, ne } from "drizzle-orm"
import { z } from "zod"

import { toolRecords } from "@/db/schema"
import { liveValues, screensRead } from "@/lib/live-values"

import { aroundScreen } from "./around-screen"

type Screen = { projectId: string; toolId: string }

const recordsOf = (
  transaction: Transaction,
  projectId: string,
  ids: string[]
) =>
  transaction
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.toolId, ids),
        ne(toolRecords.state, "void")
      )
    )
    .orderBy(asc(toolRecords.toolId))

// What a screen with columns or grids that can be locked (`lockedWhile`) holds before a save.
// Undefined for every other screen.
export async function beforeSave(
  transaction: Transaction,
  { projectId, toolId }: Screen
): Promise<JsonObject | undefined> {
  if (!hasLocks(getTool(toolId)?.fields ?? [])) {
    return undefined
  }

  const [record] = await recordsOf(transaction, projectId, [toolId])

  return record?.payload ?? {}
}

const reason = z.string().catch("")

// Refuses a save that changed a column or a grid while it is locked, in the words of its lock.
// It runs after the save in the same transaction, so both answers are as they are kept
// and nothing of a refused one stays. The screens the lock is worked out from are held
// first: one that is being saved at this moment is waited for, and then counts.
export async function refuseLocked(
  transaction: Transaction,
  screen: Screen,
  before: JsonObject | undefined,
  after: JsonObject
): Promise<void> {
  const { projectId, toolId } = screen

  const locks =
    before === undefined
      ? []
      : changedLocks(getTool(toolId)?.fields ?? [], before, after)

  if (locks.length === 0) {
    return
  }

  const others = screensRead(toolId).filter((read) => read !== toolId)

  if (others.length > 0) {
    await recordsOf(transaction, projectId, others).for("share")
  }

  const now = liveValues(toolId, after, await aroundScreen(transaction, screen))

  for (const lock of locks) {
    const why = reason.parse(now?.[lock])

    if (why !== "") {
      throw new RecordNotEditableError(why)
    }
  }
}
