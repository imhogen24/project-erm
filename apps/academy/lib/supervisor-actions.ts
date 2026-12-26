"use server"

import type { ActionContext } from "@imhogen/engine/context"
import { EngineError, isEngineError } from "@imhogen/engine/errors"

import type { ReplacementForm, SeenSupervisor } from "@/lib/replacement-fields"
import { runChange, type SaveResult } from "@/lib/run-change"
import type { ConfirmFields, RefuseFields } from "@/lib/supervisor-fields"
import { decideRequest } from "@/server/supervisors/decide-request"
import { refuseReplacement } from "@/server/supervisors/refuse-replacement"
import { replaceSupervisor } from "@/server/supervisors/replace-supervisor"

// changeAsDecider refuses whoever may not replace a supervisor as if the project
// did not exist, which an open dialog says in words of its own.
async function asDecider(change: Promise<void>): Promise<void> {
  try {
    await change
  } catch (error) {
    throw isEngineError(error, "NOT_FOUND")
      ? new EngineError(
          "NOT_FOUND",
          "You can no longer choose this team's supervisor."
        )
      : error
  }
}

export async function replaceSupervisorAction(
  projectId: string,
  { requestId, replacementId }: SeenSupervisor,
  form: ReplacementForm
): Promise<SaveResult> {
  return runChange((ctx) =>
    asDecider(
      replaceSupervisor({
        ctx,
        input: { projectId, seen: { requestId, replacementId }, form },
      })
    )
  )
}

export async function refuseReplacementAction(
  projectId: string,
  replacementId: string,
  { reason }: RefuseFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    asDecider(
      refuseReplacement({ ctx, input: { projectId, replacementId, reason } })
    )
  )
}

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
