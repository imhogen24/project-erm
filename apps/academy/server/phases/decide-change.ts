import type { ActionContext } from "@imhogen/engine/context"
import { unsafeReopenGroupIn } from "@imhogen/engine/records/record-group"
import { eq } from "drizzle-orm"

import { phaseChangeRequests, type PhaseChangeRequest } from "@/db/schema"
import { rejectChangeFields, type RejectChangeFields } from "@/lib/phase-fields"
import { phaseOfRoute } from "@/lib/project-routes"
import { sendQueued } from "@/server/email/queued-email"
import { projectNotFound } from "@/server/projects/project-errors"
import { changeProject, type InProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { auditChange } from "./change-audit"
import { clearReleases, movePhase } from "./change-phases"
import { holdWaitingChange } from "./hold-change"
import { holdPhase } from "./hold-phase"
import { keepVersion } from "./keep-version"
import { recordsOf } from "./phase-work"
import { assertSupervises } from "./supervises"
import { tellChangeApproved, tellChangeRejected } from "./tell-change"
import { clearWaiting } from "./tell-review"

type Input = { projectId: string; requestId: string }

const setRequest = (
  { transaction }: InProject,
  { id }: PhaseChangeRequest,
  values: Partial<PhaseChangeRequest>
) =>
  transaction
    .update(phaseChangeRequests)
    .set(values)
    .where(eq(phaseChangeRequests.id, id))

// Approves a request: the approved work is kept as a version, and the whole phase
// is open again with its answers as they were. Nothing signed or ticked counts any
// more. All of it, or nothing when one record is refused. Only the confirmed
// supervisor.
export async function approveChange({
  ctx,
  input: { projectId, requestId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Input
  now?: Date
}): Promise<void> {
  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    await assertSupervises(inside)

    const { transaction, actor, project } = inside

    const request = await holdWaitingChange(transaction, {
      projectId,
      requestId,
    })

    const { phase, stored } = await holdPhase(inside, request.workbook)
    const { workbook } = phase

    const records = await recordsOf(
      transaction,
      { projectId, track: project.serviceTrack, workbook },
      { hold: true }
    )

    const versionId = await keepVersion(transaction, stored, records, now)
    const by = { transaction, actor, projectId }

    await unsafeReopenGroupIn({
      ctx: { transaction, actor },
      input: { projectId, recordIds: records.map(({ id }) => id) },
      now,
    })
    // The signatures stay with the submission that was approved.
    await clearReleases(by, { workbook, now })
    await movePhase(by, { workbook, from: stored.state, to: "open", now })
    await setRequest(inside, request, {
      status: "approved",
      decidedBy: actor,
      decidedAt: now,
      replacesVersionId: versionId,
    })
    await auditChange(inside, request, { to: "approved" })
    await clearWaiting(transaction, ["phase_change_requested"], request)

    return tellChangeApproved(inside, { phase, request })
  })

  await sendQueued(ctx, emails)
}

// Rejects a request, with a reason for the team. The phase stays approved. Only the
// confirmed supervisor.
export async function rejectChange({
  ctx,
  input: { projectId, requestId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Input & RejectChangeFields
  now?: Date
}): Promise<void> {
  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    await assertSupervises(inside)

    const { transaction, actor, project } = inside

    const request = await holdWaitingChange(transaction, {
      projectId,
      requestId,
    })

    const phase = phaseOfRoute(project.serviceTrack, request.workbook)

    if (!phase) {
      throw projectNotFound()
    }

    const parsed = rejectChangeFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { reason } = parsed.data

    await setRequest(inside, request, {
      status: "rejected",
      decidedBy: actor,
      decidedAt: now,
      rejectionReason: reason,
    })
    await auditChange(inside, request, { to: "rejected", reason })
    await clearWaiting(transaction, ["phase_change_requested"], request)

    return tellChangeRejected(inside, { phase, request, reason })
  })

  await sendQueued(ctx, emails)
}

// Completes an approved request once its phase is approved again, inside that
// approval.
export async function completeChange(
  inside: InProject,
  request: PhaseChangeRequest,
  { version, now }: { version: number; now: Date }
): Promise<void> {
  await setRequest(inside, request, {
    status: "applied",
    appliedVersion: version,
    appliedAt: now,
  })
  await auditChange(inside, request, { to: "applied" })
}
