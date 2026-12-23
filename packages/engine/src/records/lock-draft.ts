import type { ActionContext, TransactionContext } from "../context"
import { isDeepStrictEqual } from "node:util"
import { eq } from "drizzle-orm"

import { toolRecords, type JsonObject } from "../db/schema"
import { payloadChanges, stateChange, writeAudit } from "../audit/audit"
import type { PendingEmail } from "../notifications/raise"
import { assertProjectActive } from "../projects/projects"
import { recordHooks } from "./hooks"
import { move } from "./move-record"
import {
  type ToolRecord,
  columns,
  nextUpdatedAt,
  unsafeLockRecord,
} from "./record"
import { InvalidTransitionError } from "./record-errors"

// Locks a draft at once, with no one to approve it: D1.4 once its email has
// gone, and D1.1 the moment the client's form comes in. The draft takes the
// system's values, if any, and moves to approved and locked in the caller's
// transaction, so the next tools open as with any lock. Nobody submitted it,
// so the document control block names the project's writer as the one who
// prepared it. A record already locked is returned as it is, so a second call
// after a first that finished does no harm.
export async function unsafeLockDraftIn({
  ctx: { transaction, actor, outbox = [] },
  input: { recordId, systemValues = {} },
}: {
  ctx: TransactionContext & { outbox?: PendingEmail[] }
  input: { recordId: string; systemValues?: JsonObject }
}): Promise<ToolRecord> {
  const current = await unsafeLockRecord(transaction, recordId)

  if (current.state === "locked") {
    return current
  }

  await assertProjectActive(transaction, current.projectId)

  if (current.state !== "draft") {
    throw new InvalidTransitionError(
      `A ${current.state} record cannot be locked straight away`
    )
  }

  const payload = { ...current.payload, ...systemValues }
  const now = new Date()

  const [approved] = await transaction
    .update(toolRecords)
    .set({
      state: "approved",
      payload,
      updatedAt: nextUpdatedAt(current),
      approvedBy: actor,
      approvedAt: now,
    })
    .where(eq(toolRecords.id, current.id))
    .returning(columns)

  if (!isDeepStrictEqual(payload, current.payload)) {
    await writeAudit(
      transaction,
      {
        recordId: current.id,
        projectId: current.projectId,
        actor,
        action: "updated",
        reason: "Filled in by the system",
      },
      payloadChanges(current.payload, payload)
    )
  }

  await writeAudit(
    transaction,
    {
      recordId: current.id,
      projectId: current.projectId,
      actor,
      action: "transitioned",
      reason: "Locked without approval",
    },
    [stateChange("draft", "approved")]
  )

  return move(transaction, actor, approved!, "locked", outbox)
}

// D1.4's Send, after the email has gone. The caller checks the permission.
export async function unsafeLockSentDraft({
  ctx: { database, actor, transport },
  input: { recordId, systemValues },
}: {
  ctx: ActionContext
  input: { recordId: string; systemValues: JsonObject }
}): Promise<ToolRecord> {
  const outbox: PendingEmail[] = []

  const locked = await database.transaction((transaction) =>
    unsafeLockDraftIn({
      ctx: { transaction, actor, outbox },
      input: { recordId, systemValues },
    })
  )

  await recordHooks().sendEmails?.(database, outbox, transport)

  return locked
}
