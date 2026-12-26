import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"

import type { SupervisorRequest } from "@/db/schema"
import type { ImhogenReason } from "@/db/supervisor-lists"
import { imhogenReasonNames } from "@/lib/supervisor-requests"
import { sendQueued, type QueuedEmail } from "@/server/email/queued-email"

import { changeRequest, lockRequest } from "./request-rows"
import { tellDeciders } from "./tell"

// Moves a locked request that waits for a contact to IMHOGEN, and tells the
// staff. The caller sends the emails once it is saved.
export async function moveLocked(
  transaction: Transaction,
  request: SupervisorRequest,
  { actor, reason, now }: { actor: string; reason: ImhogenReason; now: Date }
): Promise<QueuedEmail[]> {
  const moved = await changeRequest(transaction, request, {
    actor,
    now,
    action: "request_moved",
    reason: imhogenReasonNames[reason],
    set: { waitsFor: "imhogen", imhogenReason: reason, movedAt: now },
  })

  return tellDeciders(transaction, moved)
}

// Moves a request to IMHOGEN, such as when no contact answered in time. Returns
// whether it moved: one that was decided, or is with IMHOGEN already, stays as
// it is, so a job may run twice.
//
// It does not check that the actor may move it: whoever calls it does. Never
// pass it a request as it came.
export async function moveRequestToImhogen({
  ctx,
  input: { requestId, reason },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { requestId: string; reason: ImhogenReason }
  now?: Date
}): Promise<boolean> {
  const emails = await ctx.database.transaction(async (transaction) => {
    const { request } = await lockRequest(transaction, requestId)

    return request.status === "waiting" && request.waitsFor === "contact"
      ? moveLocked(transaction, request, { actor: ctx.actor, reason, now })
      : undefined
  })

  await sendQueued(ctx, emails ?? [])

  return emails !== undefined
}
