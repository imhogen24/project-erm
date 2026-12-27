import type { ActionContext } from "@imhogen/engine/context"
import {
  unsafeApproveGroupIn,
  unsafeSendBackGroupIn,
} from "@imhogen/engine/records/record-group"
import { eq } from "drizzle-orm"

import { phaseSubmissions, type PhaseSubmission } from "@/db/schema"
import {
  sendBackPhaseFields,
  type SendBackPhaseFields,
} from "@/lib/phase-fields"
import { phaseAfter } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"
import { sendQueued } from "@/server/email/queued-email"
import { tellResultsReady } from "@/server/linked/tell-results"
import { changeProject, type InProject } from "@/server/projects/with-project"
import { endSilence } from "@/server/supervisors/replacements"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { movePhase, openPhase } from "./change-phases"
import { completeChange } from "./decide-change"
import { holdPhase, waitingSubmission } from "./hold-phase"
import { nextVersion } from "./keep-version"
import { closeMarks, markLaterPhases } from "./make-marks"
import { alreadyDecided, cannotApprove } from "./phase-errors"
import { workOf, type PhaseWork } from "./phase-work"
import { assertNotHeld, changeInWork } from "./read-changes"
import { assertSupervises } from "./supervises"
import { tellMarked } from "./tell-marks"
import { clearSubmitted, tellApproved, tellSentBack } from "./tell-review"

type Input = {
  projectId: string
  workbook: string
  // The submission the page showed: another one is never decided unseen.
  submissionId: string
}

// The submission the supervisor has in front of them, with its phase and its
// records held.
async function toDecide(
  inside: InProject,
  { projectId, workbook, submissionId }: Input
) {
  await assertSupervises(inside)

  const { transaction, project } = inside
  const { phase, stored } = await holdPhase(inside, workbook)
  const at = { projectId, workbook: phase.workbook }
  const submission = await waitingSubmission(transaction, at)

  if (stored.state !== "in_review" || submission?.id !== submissionId) {
    throw alreadyDecided()
  }

  const work = await workOf(
    transaction,
    { ...at, track: project.serviceTrack },
    { hold: true }
  )

  return {
    phase,
    submission,
    work,
    recordIds: work.screens.flatMap(({ recordId }) => recordId ?? []),
  }
}

type Decision = Pick<PhaseSubmission, "decision"> &
  Partial<Pick<PhaseSubmission, "comment" | "checkResults" | "limitValues">>

// Deciding a phase is an answer, so the team no longer asks for somebody who does.
async function saveDecision(
  { transaction, actor, project }: InProject,
  { id }: PhaseSubmission,
  decision: Decision,
  now: Date
) {
  await transaction
    .update(phaseSubmissions)
    .set({ ...decision, decidedBy: actor, decidedAt: now })
    .where(eq(phaseSubmissions.id, id))
  await endSilence({ transaction, actor }, { projectId: project.id, now })
}

const about = ({ transaction, actor, project }: InProject) => ({
  transaction,
  actor,
  projectId: project.id,
})

// Sends a phase back to the team, saying what needs changing. Its screens are
// drafts again, and the team signs again. Only the confirmed supervisor.
export async function sendBackPhase({
  ctx,
  input: { projectId, workbook, submissionId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Input & SendBackPhaseFields
  now?: Date
}): Promise<void> {
  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    const { phase, submission, recordIds } = await toDecide(inside, {
      projectId,
      workbook,
      submissionId,
    })

    const parsed = sendBackPhaseFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { reason } = parsed.data
    const { transaction, actor } = inside

    await unsafeSendBackGroupIn({
      ctx: { transaction, actor },
      input: { projectId, recordIds, reason },
      now,
    })
    await saveDecision(
      inside,
      submission,
      { decision: "sent_back", comment: reason },
      now
    )
    await movePhase(about(inside), {
      workbook: phase.workbook,
      from: "in_review",
      to: "open",
      now,
      reason,
    })
    await clearSubmitted(transaction, { projectId, workbook: phase.workbook })

    return tellSentBack(inside, { phase, submission, reason })
  })

  await sendQueued(ctx, emails)
}

// What stops an approval, in words. A limit may have changed since the phase was
// submitted.
const problemsOf = ({ screens, checks, releases }: PhaseWork): string[] => [
  ...screens
    .filter(({ state, wrong }) => state === "notStarted" || wrong > 0)
    .map((screen) => `${toolTitle(screen)} is not complete.`),
  ...checks.flatMap(({ id, problem }) => (problem ? [`${id} ${problem}`] : [])),
  ...releases
    .filter(({ isChecked }) => !isChecked)
    .map(({ id, deliverable }) => `${id} ${deliverable} is not checked.`),
]

// Approves a phase: its screens are locked, what the approval was based on is
// kept, and the next phase of the route opens. After a change it completes the
// request instead, as the next version, and marks the later phases that used what
// changed. Only the confirmed supervisor.
export async function approvePhase({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: Input
  now?: Date
}): Promise<void> {
  const { projectId } = input

  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project } = inside
    const { phase, submission, work, recordIds } = await toDecide(inside, input)
    const { workbook } = phase

    await assertNotHeld(transaction, project, workbook, "approve")

    const problems = problemsOf(work)

    if (problems.length > 0) {
      throw cannotApprove(problems)
    }

    await unsafeApproveGroupIn({
      ctx: { transaction, actor },
      input: { projectId, recordIds },
      now,
    })
    await saveDecision(
      inside,
      submission,
      {
        decision: "approved",
        checkResults: work.checks,
        limitValues: work.limits,
      },
      now
    )

    const change = await changeInWork(transaction, { projectId, workbook })

    const version =
      change && (await nextVersion(transaction, { projectId, workbook }))

    await movePhase(about(inside), {
      workbook,
      from: "in_review",
      to: "approved",
      now,
      version,
    })

    await closeMarks(inside, { workbook, version: version ?? 1, now })

    if (change && version) {
      await completeChange(inside, change, { version, now })
    }

    await tellResultsReady(inside, phase, change)

    const marked = change ? await markLaterPhases(inside, change, now) : []

    // A changed phase opened the next one when it was first approved.
    const next = change ? undefined : phaseAfter(project.serviceTrack, workbook)

    // Last, once every screen is locked: the engine tells the team of each screen
    // it finds newly open as one locks.
    if (next) {
      await openPhase(about(inside), { workbook: next.workbook, now })
    }

    await clearSubmitted(transaction, { projectId, workbook })

    const emails = await tellApproved(inside, {
      phase,
      submission,
      next,
      isAgain: change !== undefined,
      marked,
    })

    await tellMarked(inside, { changed: phase, marked })

    return emails
  })

  await sendQueued(ctx, emails)
}
