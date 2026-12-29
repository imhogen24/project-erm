import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import {
  unsafeApproveGroupIn,
  unsafeSendBackGroupIn,
} from "@imhogen/engine/records/record-group"
import { eq } from "drizzle-orm"

import { phaseSubmissions, type PhaseSubmission } from "@/db/schema"
import { usedUpThings } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { allPass } from "@/lib/failed-tests"
import { linkedRefusal } from "@/lib/linked-projects"
import { isLast, skipRefusal } from "@/lib/phase-changes"
import {
  sendBackPhaseFields,
  thesisOnlyFields,
  type SendBackPhaseFields,
  type ThesisOnlyFields,
} from "@/lib/phase-fields"
import { passMessages, phaseResultRules } from "@/lib/phase-results"
import { phasesToSkip } from "@/lib/phase-road"
import { isLastWorkbook, routes } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"
import { sendQueued } from "@/server/email/queued-email"
import { LAYOUT } from "@/server/linked/layout-work"
import { sourceIdOf } from "@/server/linked/links"
import {
  askForLateMachines,
  sendFinishedMachine,
} from "@/server/linked/send-machines"
import { tellResultsReady } from "@/server/linked/tell-results"
import { finishProject } from "@/server/projects/finish-project"
import { changeProject, type InProject } from "@/server/projects/with-project"
import { endSilence } from "@/server/supervisors/replacements"
import { hasTestPlan } from "@/server/test-plan/plan-state"
import { clearPlanWaiting } from "@/server/test-plan/tell-plan"
import { clearTakenBack } from "@/server/thesis/tell-thesis"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"
import {
  CLOSING_FEE_CHECK_ON,
  closingFeeStatus,
} from "@/server/workspaces/closing-fee"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { movePhase } from "./change-phases"
import { completeChange } from "./decide-change"
import { holdPhase, waitingSubmission } from "./hold-phase"
import { nextVersion } from "./keep-version"
import { closeMarks, markLaterPhases } from "./make-marks"
import { openNext } from "./open-next"
import {
  alreadyDecided,
  cannotApprove,
  changeRefused,
  passRefused,
} from "./phase-errors"
import {
  resultInReview,
  workOf,
  type PhaseWork,
  type WorkResult,
} from "./phase-work"
import { assertNotHeld, changeFacts, changeInWork } from "./read-changes"
import { reviewMinutesOfPhase } from "./review-minutes"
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
    // A screen that became needed again while the phase was in review is a draft, and
    // stays one when the others are sent back.
    submittedIds: work.screens.flatMap(({ recordId, state }) =>
      state === "submitted" ? (recordId ?? []) : []
    ),
  }
}

type Decision = Pick<PhaseSubmission, "decision"> &
  Partial<
    Pick<
      PhaseSubmission,
      | "comment"
      | "checkResults"
      | "limitValues"
      | "result"
      | "resultFound"
      | "isThesisOnly"
      | "usedUp"
      | "thesisOnlyReason"
      | "failedTests"
      | "reviewMinutesRequired"
      | "reviewMinutesId"
    >
  >

// Deciding a phase is an answer, so the team no longer asks for somebody who does.
// On a final approval, `finishProject` ends any open replacement as finished.
async function saveDecision(
  { transaction, actor, project }: InProject,
  { id }: PhaseSubmission,
  decision: Decision,
  now: Date,
  { endSilenceToo = true }: { endSilenceToo?: boolean } = {}
) {
  await transaction
    .update(phaseSubmissions)
    .set({ ...decision, decidedBy: actor, decidedAt: now })
    .where(eq(phaseSubmissions.id, id))

  if (endSilenceToo) {
    await endSilence({ transaction, actor }, { projectId: project.id, now })
  }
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
    const { phase, submission, submittedIds } = await toDecide(inside, {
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
      input: { projectId, recordIds: submittedIds, reason },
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

// What a thesis-only pass says, checked against the phase's result. One the team asked
// for while tests still fail needs every point again but the date, which counted when
// they submitted.
function readPass(
  { asksThesisOnly }: PhaseSubmission,
  work: PhaseWork,
  result: WorkResult | undefined,
  input: ThesisOnlyFields
): ThesisOnlyFields {
  if (asksThesisOnly && allPass(work.checks)) {
    throw passRefused(passMessages.testsPassNow)
  }

  if (asksThesisOnly && work.passRefusal) {
    throw passRefused(work.passRefusal)
  }

  if (!result) {
    throw passRefused(passMessages.notAllowed)
  }

  const { asksUsedUp } = phaseResultRules[result.result]
  const parsed = thesisOnlyFields({ asksUsedUp }).safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { usedUp, reason } = parsed.data

  // Each once, and none where the result does not ask.
  return {
    usedUp: asksUsedUp
      ? usedUpThings.filter((each) => usedUp.includes(each))
      : [],
    reason,
  }
}

// Keeps what the bad result was and whether only the thesis opened, in the audit log.
const auditResult = (
  { transaction, actor, project }: InProject,
  workbook: Workbook,
  { result, found }: WorkResult,
  pass: ThesisOnlyFields | undefined
) =>
  writeAudit(
    transaction,
    {
      recordId: null,
      projectId: project.id,
      actor,
      action: "updated",
      reason: pass?.reason,
    },
    [
      {
        field: `phase_result.${workbook}`,
        oldValue: null,
        newValue: {
          result,
          found,
          isThesisOnly: pass !== undefined,
          usedUp: pass?.usedUp ?? [],
        },
      },
    ]
  )

// Approves a phase, with `asked` for the thesis only. Both kinds go through here, so
// neither forgets what follows from an approval. Its screens are locked, what the
// approval was based on is kept, and the next phase on the project's road opens. A
// thesis-only pass first puts away the phases in between. After a change it completes
// the request too, as the next version, and marks the later phases that used what
// changed. All of it, or nothing. Only the confirmed supervisor.
async function approve(
  {
    ctx,
    input,
    now: givenNow,
    checkClosingFee = CLOSING_FEE_CHECK_ON,
  }: Approving,
  asked?: ThesisOnlyFields
): Promise<void> {
  const { projectId } = input

  // The final approval changes the project itself, so it holds it fully from the start,
  // after the project it was started from, which a finished machine writes to.
  const lock = isLastWorkbook(input.workbook) ? "update" : undefined
  const holdsFirst = lock && (await sourceIdOf(ctx.database, projectId))
  const gate = { ctx, projectId, lock, holdsFirst } as const

  const emails = await changeProject(gate, async (inside) => {
    const { transaction, actor, project } = inside
    // Taken once the projects are held, so the times of a submission and of a machine's
    // final approval are in the order they were saved in (askForLateMachines).
    const now = givenNow ?? new Date()
    const { phase, submission, work, recordIds } = await toDecide(inside, input)
    const { workbook } = phase
    const isFinal = isLast(project.serviceTrack, workbook)

    const before = await changeFacts(transaction, project, {
      checkClosingFee,
      now,
    })

    const result = resultInReview(submission, work)
    const pass = asked && readPass(submission, work, result, asked)
    // The tests that still fail, which readPass found all in order.
    const failedTests = pass && submission.asksThesisOnly && work.tests

    // Of tests that still fail, the checks below say what is wrong.
    if (
      !pass &&
      result &&
      result.result !== "tests_failed" &&
      !phaseResultRules[result.result].allowsApproval
    ) {
      throw passRefused(passMessages.onlyThesis)
    }

    const cannotSkip = pass && skipRefusal(before, workbook)

    if (cannotSkip) {
      throw changeRefused(cannotSkip)
    }

    await assertNotHeld(transaction, project, workbook, "approve", {
      checkClosingFee,
      now,
    })

    // Ask before movePhase takes the phase out of review, so an in-time submission on a
    // plan that has ended since still unlocks the clean copy.
    const feeBeforeMove = isFinal
      ? await closingFeeStatus(transaction, projectId, { now })
      : undefined

    const change = await changeInWork(transaction, { projectId, workbook })

    const reviewMinutes = await reviewMinutesOfPhase(transaction, {
      projectId,
      workspaceId: inside.details.workspaceId,
      track: project.serviceTrack,
      workbook,
      changeApprovedAt: change?.decidedAt,
      holdWorkspace: true,
    })

    const problems = [
      ...(failedTests ? [] : problemsOf(work)),
      ...(reviewMinutes?.problems ?? []),
    ]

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
        ...(result && {
          result: result.result,
          resultFound: { found: result.found, screen: result.screen },
        }),
        ...(failedTests && { failedTests }),
        ...(pass && {
          isThesisOnly: true,
          usedUp: pass.usedUp.length > 0 ? pass.usedUp : null,
          thesisOnlyReason: pass.reason,
        }),
        ...(reviewMinutes?.found && {
          reviewMinutesRequired: true,
          reviewMinutesId: reviewMinutes.found.id,
        }),
      },
      now,
      { endSilenceToo: !isFinal }
    )

    if (result) {
      await auditResult(inside, workbook, result, pass)
    }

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

    if (
      routes[project.serviceTrack].phases.at(-1)!.workbook === workbook &&
      feeBeforeMove?.answer !== "owed"
    ) {
      await unlockCleanCopy(transaction, projectId, now)
    }

    if (change && version) {
      await completeChange(inside, change, { version, now })
    }

    // At the final approval only once the project is finished, below.
    if (!isFinal) {
      await tellResultsReady(inside, phase, change)
    }

    const usedChanged = change ? await markLaterPhases(inside, change, now) : []

    for (const { workbook: skipped } of pass
      ? phasesToSkip(before, workbook)
      : []) {
      await movePhase(about(inside), {
        workbook: skipped,
        from: "open",
        to: "skipped",
        now,
        reason: pass?.reason,
      })

      // Its plan waits for nobody while the phase is put away.
      if (hasTestPlan(skipped)) {
        await clearPlanWaiting(transaction, projectId)
      }
    }

    const opened = await openNext(inside, { workbook, now })
    const after = await changeFacts(transaction, project)

    // Nobody hears of a mark on a phase that stays skipped. One on the phase that just
    // opened is in `opened` already.
    const marked = [
      ...usedChanged
        .filter(
          (later) =>
            later !== opened.next &&
            after.phases.some(
              ({ workbook, state }) =>
                workbook === later.workbook && state !== "skipped"
            )
        )
        .map((later) => ({ phase: later, changed: phase })),
      ...opened.marked,
    ]

    await clearSubmitted(transaction, { projectId, workbook })
    await clearTakenBack(transaction, project)

    const emails = await tellApproved(inside, {
      phase,
      submission,
      next: opened.next,
      isFinal,
      isAgain: change !== undefined,
      thesisOnlyReason: pass?.reason,
      mayFeedAgain:
        linkedRefusal(before) !== undefined &&
        linkedRefusal(after) === undefined,
      marked: [...new Set(marked.map((each) => each.phase))],
    })

    await tellMarked(inside, marked)

    if (isFinal) {
      await finishProject(inside, { now })
      // It takes no place of its plan any more, so its results can start now.
      await tellResultsReady(inside, phase, change)
    }

    // Last, as the machine counts as finished only now.
    const sent = isFinal
      ? await sendFinishedMachine(inside, { now })
      : workbook === LAYOUT
        ? await askForLateMachines(inside, {
            since: submission.submittedAt,
            now,
          })
        : []

    return [...emails, ...sent]
  })

  await sendQueued(ctx, emails)
}

type Approving = {
  ctx: ActionContext
  input: Input
  now?: Date
  // For tests to exercise the closing fee switch without changing production.
  checkClosingFee?: boolean
}

export const approvePhase = (approving: Approving): Promise<void> =>
  approve(approving)

// Approves a phase that ended with a bad result, and opens only the thesis.
export const openThesisOnly = ({
  ctx,
  input: { usedUp, reason, ...input },
  now,
}: Omit<Approving, "input"> & {
  input: Input & ThesisOnlyFields
}): Promise<void> => approve({ ctx, input, now }, { usedUp, reason })
