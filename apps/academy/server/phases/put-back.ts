import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { unsafePutBackGroupIn } from "@imhogen/engine/records/record-group"
import { and, eq } from "drizzle-orm"

import {
  phaseChangeRequests,
  phaseSubmissions,
  type PhaseChangeRequest,
} from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { changeMessages } from "@/lib/phase-changes"
import { putBackFields, type PutBackFields } from "@/lib/phase-fields"
import { lapseScreenChecks } from "@/server/ai-check/lapse"
import { sendQueued } from "@/server/email/queued-email"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import { changeProject } from "@/server/projects/with-project"
import { endSilence } from "@/server/supervisors/replacements"
import { hasTestPlan } from "@/server/test-plan/plan-state"
import { takePlanBack } from "@/server/test-plan/take-back"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { auditChange } from "./change-audit"
import { dropSignatures, movePhase, putReleasesBack } from "./change-phases"
import { holdPhase, waitingSubmission } from "./hold-phase"
import { keptRecordsOf, keptVersionsOf } from "./kept-versions"
import { openNext } from "./open-next"
import { changeRefused, onlySupervisorPutsBack } from "./phase-errors"
import { optionalScreensOf, recordsOf } from "./phase-work"
import { assertSupervises } from "./supervises"
import { tellPutBack } from "./tell-change"
import { tellMarked } from "./tell-marks"
import { saveExplanations, textsOf } from "./test-explanations"
import { clearSubmitted } from "./tell-review"

// The request the phase is open for, held until the transaction ends. Refused once
// it ended in any way.
async function holdOpenChange(
  transaction: Transaction,
  { projectId, requestId }: { projectId: string; requestId: string }
): Promise<PhaseChangeRequest> {
  const [request] = isUuid(requestId)
    ? await transaction
        .select()
        .from(phaseChangeRequests)
        .where(
          and(
            eq(phaseChangeRequests.id, requestId),
            eq(phaseChangeRequests.projectId, projectId)
          )
        )
        .for("update")
    : []

  if (!request) {
    throw projectNotFound()
  }

  if (request.status !== "approved") {
    throw changeRefused(changeMessages.noOpenChange)
  }

  return request
}

// Puts back the version that an open change replaced, with its answers, its
// approval, its signatures, its release list and its texts about failed tests. The phase is approved again as that
// version, the change is over, and what the team typed for it stays only in the audit
// log. Nothing is checked: the supervisor approved this work before. All of it, or
// nothing when one record is refused. Only the confirmed supervisor.
export async function putVersionBack({
  ctx,
  input: { projectId, requestId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  // The request on the page, so nobody ends a later one unseen.
  input: PutBackFields & { projectId: string; requestId: string }
  now?: Date
}): Promise<void> {
  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project, roles } = inside

    if (!roles.includes("SUP") || roles.some(isStudentRole)) {
      throw onlySupervisorPutsBack()
    }

    await assertSupervises(inside)

    const request = await holdOpenChange(transaction, { projectId, requestId })
    const { phase, stored } = await holdPhase(inside, request.workbook)
    const at = { projectId, workbook: phase.workbook }

    if (stored.state === "approved") {
      throw changeRefused(changeMessages.noOpenChange)
    }

    const parsed = putBackFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { reason } = parsed.data

    // An approved request always holds the version it replaced.
    const version = (await keptVersionsOf(transaction, at)).find(
      ({ id }) => id === request.replacesVersionId
    )!

    const records = await recordsOf(
      transaction,
      { ...at, track: project.serviceTrack },
      { hold: true }
    )

    await unsafePutBackGroupIn({
      ctx: { transaction, actor },
      input: {
        projectId,
        recordIds: records.map(({ id }) => id),
        copies: await keptRecordsOf(transaction, version.id),
        reason,
      },
      now,
    })
    await lapseScreenChecks(
      { transaction, actor, projectId },
      {
        toolIds: [
          ...records.map(({ toolId }) => toolId),
          ...optionalScreensOf({
            track: project.serviceTrack,
            workbook: at.workbook,
          }),
        ],
        now,
      }
    )

    const waiting = await waitingSubmission(transaction, at)

    if (waiting) {
      await transaction
        .update(phaseSubmissions)
        .set({
          decision: "put_back",
          putBackVersion: version.number,
          decidedBy: actor,
          decidedAt: now,
        })
        .where(eq(phaseSubmissions.id, waiting.id))
      // Ending a review is an answer, so the team no longer asks for somebody
      // who gives one.
      await endSilence({ transaction, actor }, { projectId, now })
    }

    // Nor does a test plan of the change that waits for approval.
    if (
      hasTestPlan(phase.workbook) &&
      (await takePlanBack({ transaction, actor }, projectId, now))
    ) {
      await endSilence({ transaction, actor }, { projectId, now })
    }

    const by = { transaction, actor, projectId }

    await dropSignatures(by, { workbook: phase.workbook, reason })
    await putReleasesBack(by, { workbook: phase.workbook, now, reason })
    await saveExplanations(by, {
      workbook: phase.workbook,
      texts: textsOf(version.submission.failedTests ?? []),
      now,
      reason,
    })
    await movePhase(by, {
      workbook: phase.workbook,
      from: stored.state,
      to: "approved",
      // As it was approved then.
      now: version.approvedAt,
      version: version.number,
      reason,
    })
    await transaction
      .update(phaseChangeRequests)
      .set({
        status: "put_back",
        putBackBy: actor,
        putBackAt: now,
        putBackReason: reason,
      })
      .where(eq(phaseChangeRequests.id, request.id))
    await auditChange(inside, request, { to: "put_back", reason })

    // Nearly always nothing. But an earlier phase may have come back to the ordinary
    // way during the change, and what follows this one is then still shut.
    const { next, marked } = await openNext(inside, {
      workbook: phase.workbook,
      now,
    })

    await clearSubmitted(transaction, at)
    await tellMarked(inside, marked)

    return tellPutBack(inside, {
      phase,
      request,
      version: version.number,
      reason,
      next,
    })
  })

  await sendQueued(ctx, emails)
}
