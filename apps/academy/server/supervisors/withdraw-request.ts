import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext, TransactionContext } from "@imhogen/engine/context"

import type { SupervisorRequest } from "@/db/schema"

import { changeRequest, lockRequest } from "./request-rows"
import { alreadyDecided } from "./supervisor-errors"

// Ends the locked request of a project, waiting or confirmed.
export function withdrawLocked(
  transaction: Transaction,
  request: SupervisorRequest,
  { actor, now }: { actor: string; now: Date }
): Promise<SupervisorRequest> {
  return changeRequest(transaction, request, {
    actor,
    now,
    action: "request_withdrawn",
    set: { status: "withdrawn" },
  })
}

// Ends a waiting or confirmed request, for when a team drops its supervisor, in
// the caller's transaction. Only a supervisor who had accepted is told. Who
// confirmed it stays on the row.
//
// It does not check that the actor may do this for the project: whoever calls
// it does. Never pass it a request as it came.
export async function withdrawRequestIn(
  { transaction, actor }: TransactionContext,
  { requestId, now }: { requestId: string; now: Date }
): Promise<SupervisorRequest> {
  const { request } = await lockRequest(transaction, requestId)

  if (request.status !== "waiting" && request.status !== "confirmed") {
    throw alreadyDecided()
  }

  return withdrawLocked(transaction, request, { actor, now })
}

// The same in a transaction of its own.
export async function withdrawRequest({
  ctx: { database, actor },
  input: { requestId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { requestId: string }
  now?: Date
}): Promise<SupervisorRequest> {
  return database.transaction((transaction) =>
    withdrawRequestIn({ transaction, actor }, { requestId, now })
  )
}
