"use server"

import type { ActionContext } from "@imhogen/engine/context"
import { EngineError, isEngineError } from "@imhogen/engine/errors"

import { runChange, type SaveResult } from "@/lib/run-change"
import type { ConfirmFields, RefuseFields } from "@/lib/supervisor-fields"
import { decideRequest } from "@/server/supervisors/decide-request"

type Decision = Parameters<typeof decideRequest>[0]["input"]

// decideRequest checks who may decide, and everything that was filled in. A
// request that moved on while the page was open, such as to IMHOGEN, is not
// found any more, which an open dialog says in words of its own.
async function decide(ctx: ActionContext, input: Decision) {
  try {
    await decideRequest({ ctx, input })
  } catch (error) {
    throw isEngineError(error, "NOT_FOUND")
      ? new EngineError("NOT_FOUND", "This request no longer waits for you.")
      : error
  }
}

export async function confirmSupervisorAction(
  requestId: string,
  { title, isOnStaff }: ConfirmFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    decide(ctx, { requestId, decision: "confirm", title, isOnStaff })
  )
}

export async function refuseSupervisorAction(
  requestId: string,
  { reason }: RefuseFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    decide(ctx, { requestId, decision: "refuse", reason })
  )
}
