import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { and, desc, eq } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type {
  CheckResult,
  FailedTest,
  PhaseState,
  ResultFound,
  UsedUp,
} from "@/db/project-lists"
import {
  people,
  phaseChangeRequests,
  phaseSubmissions,
  type PhaseChangeRequest,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { allPass, isReached } from "@/lib/failed-tests"
import { linkedRefusal } from "@/lib/linked-projects"
import type { ReviewMinutesCheck } from "@/lib/minutes/review-minutes"
import { changeRefusal, holdsOn, type Hold } from "@/lib/phase-changes"
import { phaseResultRules, resultName } from "@/lib/phase-results"
import { isSkipped } from "@/lib/phase-road"
import { isEarlier } from "@/lib/phase-versions"
import {
  shownState,
  type ReviewDecision,
  type ShownPhaseState,
} from "@/lib/phase-state"
import { phaseOfRoute, routes, type Phase } from "@/lib/project-routes"
import { withStarts } from "@/server/limits/read-limits"
import { targetDateOf } from "@/server/projects/calendar-rows"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole, supervisorOn } from "@/server/projects/project-people"
import {
  isActive,
  openProject,
  type OpenedProject,
} from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { answersNow, changedFields, keptAnswers } from "./changed-fields"
import {
  keptTestsOf,
  keptVersionsOf,
  replacedAt,
  type KeptVersion,
} from "./kept-versions"
import { SCREENS_NOT_READY } from "./phase-errors"
import { mayCheckCompleteness } from "./may-check-completeness"
import { rowsOf, signaturesOf, signingHolders } from "./phase-signatures"
import {
  listsTests,
  recordsOf,
  resultInReview,
  whyNoPass,
  workOf,
  type ReleaseAnswer,
  type ScreenWork,
  type WorkResult,
} from "./phase-work"
import { CLOSING_FEE_CHECK_ON } from "@/server/workspaces/closing-fee"
import { changeFacts } from "./read-changes"
import { marksOf, type MarkView } from "./read-marks"
import { skipOf, thesisOnlyPassesOf, type Skip } from "./read-road"
import { keptReviewMinutes, reviewMinutesOfPhase } from "./review-minutes"
import { studentRow, supervisorRow, type SignOffRow } from "./sign-off-rows"
import { whyNoSupervisor } from "./why-no-supervisor"

export type Review = {
  id: string
  submittedAt: Date
  submittedBy: string
  decision: ReviewDecision
  // The version that was put back while it was in review, for one that ended so.
  putBackVersion?: number
  // Whether it was approved with a thesis-only pass, whose reason is the comment.
  isThesisOnly: boolean
  decidedAt: Date
  decidedBy: string
  comment?: string
}

// The bad result of a phase: as its screens say it now, or as it was approved.
export type ResultView = ResultFound & {
  name: string
  // Once it is approved.
  decided?: {
    isThesisOnly: boolean
    // Only of a pass for too little evidence.
    usedUp: UsedUp[]
    why?: string
    at: Date
    by: string
  }
  // Why the project may not feed a linked one, if something keeps it from that.
  linkedRefusal?: string
}

// A kept version the page lists.
export type EarlierVersion = {
  number: number
  approvedAt: Date
  approvedBy: string
  isThesisOnly: boolean
  // When the last change that replaced it was approved.
  replacedAt?: Date
}

// The version an open change replaced, and what is different from it now.
export type Replaced = {
  requestId: string
  version: number
  // The labels of the changed fields, by the screen's ID.
  changed: ReadonlyMap<string, string[]>
}

// Each request to change the phase, and what came of it.
export type PhaseChange = {
  id: string
  askedAt: Date
  askedBy: string
  reason: string
  screens: { toolId: string; name: string }[]
  affectedIds?: string
  // Left out while it waits.
  decided?: {
    as: "approved" | "rejected" | "withdrawn"
    at: Date
    by: string
    reason?: string
  }
  result?:
    | { kind: "open" }
    | { kind: "approved"; version: number; at: Date }
    | {
        kind: "put_back"
        version: number
        at: Date
        by: string
        reason: string
      }
    | { kind: "project_closed" }
}

export type PhaseView = {
  opened: OpenedProject
  phase: Phase
  state: ShownPhaseState
  // Whether its screens can be read: not of one that never opened.
  isOpened: boolean
  result?: ResultView
  // The phase whose thesis-only pass skips this one, its result, and the decision.
  skippedBy?: Skip
  // The number of the approved work, 1 until it was changed.
  approvedVersion: number
  // Why another phase stops this one from being submitted, or from being approved.
  held: string[]
  // The same, each with where it is settled.
  holds: Hold[]
  // What it used of an earlier phase that changed since: the oldest first until it is
  // settled, then the newest first.
  marks: { open: MarkView[]; closed: MarkView[] }
  // The newest first. The first one may wait.
  changes: PhaseChange[]
  // While the phase is open, or in review, for a change.
  replaced?: Replaced
  // The newest first.
  earlier: EarlierVersion[]
  targetDate?: string
  screens: ScreenWork[]
  // Said in place of the screens while none is built.
  noScreens?: string
  checks: CheckResult[]
  // False while the phase is not open, and for one that is approved with no
  // submission, as some sample projects are: nothing was checked then.
  wasChecked: boolean
  // Shown after Checks while the workspace requires review minutes, or on an approved
  // phase if it required them at approval.
  reviewMinutes?: ReviewMinutesCheck
  // The tests that failed or were not run, with the team's texts: of an approved phase
  // what was kept with the approval.
  failedTests: FailedTest[]
  // Only while the phase is under way, in one whose team may ask for a thesis-only pass
  // with its failed tests.
  thesisPass?: {
    // Its target date, if there is one.
    from?: string
    // Whether this person may ask for it now, and whether nothing is missing.
    mayAsk: boolean
    isReady: boolean
    // Why it may not be asked for as the work is now, or nothing (whyNoPass).
    refusal?: string
  }
  // Of the last phase: the failed tests of the passes in force, for the thesis.
  limitations: { phase: Phase; tests: FailedTest[] }[]
  releases: ReleaseAnswer[]
  signOffs: SignOffRow[]
  reviews: Review[]
  // The submission that waits for the supervisor.
  submitted?: { at: Date; by: string }
  // The work as this page shows it, sent along with a signature.
  version: string
  // Every point but the signatures holds, of a full pass or of a thesis-only pass, so
  // it can be signed.
  isComplete: boolean
  isReadyToSubmit: boolean
  // The submission that waits for a decision.
  waitingId?: string
  // What this person may do, all none on a closed project.
  may: {
    fillIn: boolean
    // Open the page Completeness check, which the plan must include.
    checkCompleteness: boolean
    decide: boolean
    // The two ways to approve it, which its result allows. Only with `decide`.
    approve: boolean
    openThesisOnly?: { asksUsedUp: boolean }
  }
  // The same, about a change to the phase once it is approved.
  mayChange: {
    ask: boolean
    withdraw: boolean
    decide: boolean
    // The version the change replaced.
    putBack: boolean
  }
  // About data it used that changed: who says what was checked, and who agrees.
  mayMark: { answer: boolean; decide: boolean }
}

async function submissionsOf(
  transaction: Transaction,
  projectId: string,
  workbook: Workbook
) {
  const submitter = alias(people, "submitter")
  const decider = alias(people, "decider")

  const rows = await transaction
    .select({
      submission: phaseSubmissions,
      submittedBy: submitter.name,
      decidedBy: decider.name,
    })
    .from(phaseSubmissions)
    .innerJoin(submitter, eq(submitter.id, phaseSubmissions.submittedBy))
    .leftJoin(decider, eq(decider.id, phaseSubmissions.decidedBy))
    .where(
      and(
        eq(phaseSubmissions.projectId, projectId),
        eq(phaseSubmissions.workbook, workbook)
      )
    )
    .orderBy(desc(phaseSubmissions.submittedAt), desc(phaseSubmissions.id))

  return rows.map(({ submission, submittedBy, decidedBy }) => ({
    ...submission,
    submittedBy,
    decidedBy,
  }))
}

type Submission = Awaited<ReturnType<typeof submissionsOf>>[number]

async function changesOf(
  transaction: Transaction,
  projectId: string,
  workbook: Workbook,
  screens: readonly { toolId: string; name: string }[],
  kept: readonly KeptVersion[]
): Promise<PhaseChange[]> {
  const asker = alias(people, "asker")
  const decider = alias(people, "decider")
  const restorer = alias(people, "restorer")

  const rows = await transaction
    .select({
      request: phaseChangeRequests,
      askedBy: asker.name,
      decidedBy: decider.name,
      putBackBy: restorer.name,
    })
    .from(phaseChangeRequests)
    .innerJoin(asker, eq(asker.id, phaseChangeRequests.requestedBy))
    .leftJoin(decider, eq(decider.id, phaseChangeRequests.decidedBy))
    .leftJoin(restorer, eq(restorer.id, phaseChangeRequests.putBackBy))
    .where(
      and(
        eq(phaseChangeRequests.projectId, projectId),
        eq(phaseChangeRequests.workbook, workbook)
      )
    )
    .orderBy(
      desc(phaseChangeRequests.requestedAt),
      desc(phaseChangeRequests.id)
    )

  return rows.map(({ request, askedBy, decidedBy, putBackBy }) => ({
    id: request.id,
    askedAt: request.requestedAt,
    askedBy,
    reason: request.reason,
    screens: request.screens.map((toolId) => ({
      toolId,
      name: screens.find((screen) => screen.toolId === toolId)?.name ?? "",
    })),
    affectedIds: request.affectedIds ?? undefined,
    decided: decidedOf(request, decidedBy),
    result: resultOf(request, {
      putBackBy,
      replaced: kept.find(({ id }) => id === request.replacesVersionId)?.number,
    }),
  }))
}

function decidedOf(
  { status, decidedAt, rejectionReason }: PhaseChangeRequest,
  by: string | null
): PhaseChange["decided"] {
  if (status === "requested" || !decidedAt || !by) {
    return undefined
  }

  return {
    // One that was applied, or put back, was approved first.
    as: status === "applied" || status === "put_back" ? "approved" : status,
    at: decidedAt,
    by,
    reason: rejectionReason ?? undefined,
  }
}

function resultOf(
  {
    status,
    appliedVersion,
    appliedAt,
    putBackAt,
    putBackReason,
    endedByClosing,
  }: PhaseChangeRequest,
  { putBackBy, replaced }: { putBackBy: string | null; replaced?: number }
): PhaseChange["result"] {
  if (status === "approved") {
    return { kind: "open" }
  }

  if (appliedVersion && appliedAt) {
    return { kind: "approved", version: appliedVersion, at: appliedAt }
  }

  if (putBackAt && putBackBy && putBackReason && replaced) {
    return {
      kind: "put_back",
      version: replaced,
      at: putBackAt,
      by: putBackBy,
      reason: putBackReason,
    }
  }

  return endedByClosing ? { kind: "project_closed" } : undefined
}

const reviewsOf = (submissions: readonly Submission[]): Review[] =>
  submissions.flatMap(
    ({
      id,
      submittedAt,
      submittedBy,
      decision,
      decidedAt,
      decidedBy,
      comment,
      isThesisOnly,
      thesisOnlyReason,
      putBackVersion,
    }) =>
      decision && decidedAt && decidedBy
        ? [
            {
              id,
              submittedAt,
              submittedBy,
              decision,
              decidedAt,
              decidedBy,
              isThesisOnly,
              comment: comment ?? thesisOnlyReason ?? undefined,
              putBackVersion: putBackVersion ?? undefined,
            },
          ]
        : []
  )

// The submission an approved phase was approved by: that of its version, which was
// put back if it is kept, or else the last one approved.
const inForceOf = (
  submissions: readonly Submission[],
  kept: readonly KeptVersion[],
  version: number
): Submission | undefined => {
  const back = kept.find(({ number }) => number === version)

  return submissions.find(({ id, decision }) =>
    back ? id === back.submission.id : decision === "approved"
  )
}

// The bad result a page shows: of an approved phase what was kept with its approval,
// and of one under way what its screens say.
function resultView(
  state: PhaseState,
  now: WorkResult | undefined,
  approval: Submission | undefined
): Omit<ResultView, "linkedRefusal"> | undefined {
  if (state !== "approved") {
    return now && { ...now, name: resultName(now.result) }
  }

  if (
    !approval?.result ||
    !approval.resultFound ||
    !approval.decidedAt ||
    !approval.decidedBy
  ) {
    return undefined
  }

  return {
    ...approval.resultFound,
    name: resultName(approval.result),
    decided: {
      isThesisOnly: approval.isThesisOnly,
      usedUp: approval.usedUp ?? [],
      why: approval.thesisOnlyReason ?? undefined,
      at: approval.decidedAt,
      by: approval.decidedBy,
    },
  }
}

// What an open change differs in from the version it replaced.
async function replacedBy(
  transaction: Transaction,
  { id, replacesVersionId }: PhaseChangeRequest,
  kept: readonly KeptVersion[],
  records: readonly ToolRecord[]
): Promise<Replaced | undefined> {
  const version = kept.find((each) => each.id === replacesVersionId)

  return (
    version && {
      requestId: id,
      version: version.number,
      changed: changedFields(
        await keptAnswers(transaction, version.id),
        await answersNow(transaction, records)
      ),
    }
  )
}

// The kept versions the page lists, the newest first.
async function earlierOf(
  transaction: Transaction,
  kept: readonly KeptVersion[],
  phase: Parameters<typeof isEarlier>[1]
): Promise<EarlierVersion[]> {
  const listed = kept.filter(({ number }) => isEarlier(number, phase))

  const replaced = await replacedAt(
    transaction,
    listed.map(({ id }) => id)
  )

  return listed.map(({ id, number, approvedAt, approvedBy, submission }) => ({
    number,
    approvedAt,
    approvedBy,
    isThesisOnly: submission.isThesisOnly,
    replacedAt: replaced.get(id),
  }))
}

async function read(
  transaction: Transaction,
  actor: string,
  opened: OpenedProject,
  phase: Phase,
  now: Date,
  checkClosingFee: boolean
): Promise<PhaseView> {
  const { project, roles } = opened
  const projectId = project.id
  const { workbook } = phase

  const facts = await changeFacts(transaction, project, { checkClosingFee })
  const stored = facts.phases.find((each) => each.workbook === workbook)

  const inWork = facts.openChanges.find(
    (change) => change.workbook === workbook && change.status === "approved"
  )

  const submissions = await submissionsOf(transaction, projectId, workbook)
  const [last] = submissions
  const kept = await keptVersionsOf(transaction, { projectId, workbook })
  const version = stored?.version ?? 1

  const isPassed = facts.approvals.some(
    (each) => each.workbook === workbook && each.isThesisOnly
  )

  const state = shownState(stored?.state, {
    last,
    reopenedAt: inWork?.decidedAt,
    isLeftOut: isSkipped(facts, workbook),
    isThesisOnly: isPassed,
  })

  // As in the menu: one that was put away and waits on the road again had opened.
  const isOpened = stored !== undefined

  // The submission the page is about: the one that was approved, or the last.
  const shown =
    stored?.state === "approved" ? inForceOf(submissions, kept, version) : last

  const isOpen = stored?.state === "open"

  const work = await workOf(
    transaction,
    { projectId, track: project.serviceTrack, workbook },
    {
      isOpened,
      keptLimits:
        stored?.state === "approved" && shown
          ? withStarts(shown.limitValues)
          : undefined,
    }
  )

  // A phase in review or approved shows the signatures that went with it, which
  // the work did not change since: nobody could.
  const signatures = await signaturesOf(
    transaction,
    { projectId, workbook },
    isOpen ? undefined : shown?.id
  )

  const rows = rowsOf(workbook, {
    holders: await signingHolders(transaction, projectId),
    signatures,
    counts: ({ version }) => !isOpen || version === work.version,
  })

  const supervisor = await supervisorOn(transaction, projectId)

  const isConfirmed =
    supervisor !== undefined &&
    (await isConfirmedSupervisor(transaction, {
      projectId,
      personId: supervisor.id,
    }))

  const targetDate = await targetDateOf(transaction, projectId, phase.number)
  const isActiveNow = isActive(project)
  const isStudent = roles.some(isStudentRole)
  const mayFillIn = isActiveNow && isStudent && isOpen

  const mayDecide =
    isActiveNow &&
    !isStudent &&
    roles.includes("SUP") &&
    isConfirmed &&
    supervisor.id === actor

  const holds =
    isActiveNow && (stored?.state === "open" || stored?.state === "in_review")
      ? holdsOn(facts, workbook, isOpen ? "submit" : "approve")
      : []

  const changes = await changesOf(
    transaction,
    projectId,
    workbook,
    work.screens,
    kept
  )

  const marks = stored
    ? await marksOf(transaction, {
        projectId,
        track: project.serviceTrack,
        workbook,
        state: stored.state,
      })
    : []

  const isRequested = changes[0] !== undefined && !changes[0].decided

  const isInReview = stored?.state === "in_review"

  const resultNow = isInReview ? resultInReview(last, work) : work.result

  const result =
    stored && stored.state !== "skipped"
      ? resultView(stored.state, resultNow, shown)
      : undefined

  const maySettle = mayDecide && isInReview
  const rules = resultNow && phaseResultRules[resultNow.result]

  // One the team asked for with failed tests needs every point again but the date.
  const mayPass =
    rules !== undefined && !(last?.asksThesisOnly && work.passRefusal)

  const noPass = whyNoPass(workbook, work, targetDate, now)
  const isPassReady = !noPass

  const isSigned =
    isConfirmed &&
    holds.length === 0 &&
    rows.every(({ holders, signed }) => holders.length > 0 && signed?.counts)

  const isApprovedNow = stored?.state === "approved"

  const reviewMinutes =
    !isOpened || state === "skipped" || state === "not_open"
      ? undefined
      : isApprovedNow
        ? await keptReviewMinutes(transaction, {
            track: project.serviceTrack,
            workbook,
            submission: shown,
          })
        : await reviewMinutesOfPhase(transaction, {
            projectId,
            workspaceId: opened.details.workspaceId,
            track: project.serviceTrack,
            workbook,
            changeApprovedAt: inWork?.decidedAt,
          })

  const limitations =
    routes[project.serviceTrack].phases.at(-1)?.workbook === workbook
      ? (await thesisOnlyPassesOf(transaction, project)).passes
          .filter(({ failedTests }) => failedTests.length > 0)
          .map(({ phase, failedTests: tests }) => ({ phase, tests }))
      : []

  return {
    opened,
    phase,
    state,
    isOpened,
    result: result && { ...result, linkedRefusal: linkedRefusal(facts) },
    skippedBy: skipOf(facts, workbook),
    approvedVersion: version,
    held: holds.map(({ why }) => why),
    holds,
    marks: {
      open: marks.filter(({ closed }) => !closed),
      closed: marks
        .filter(({ closed }) => closed)
        .toSorted(
          (one, other) => other.closed!.at.getTime() - one.closed!.at.getTime()
        ),
    },
    changes,
    replaced:
      inWork &&
      (await replacedBy(
        transaction,
        inWork,
        kept,
        await recordsOf(transaction, {
          projectId,
          track: project.serviceTrack,
          workbook,
        })
      )),
    earlier: await earlierOf(transaction, kept, {
      version,
      isChanging: inWork !== undefined,
    }),
    targetDate,
    screens: work.screens,
    noScreens: work.screens.length === 0 ? SCREENS_NOT_READY : undefined,
    // What the approval was based on, whatever a limit says now.
    checks: isApprovedNow && shown ? shown.checkResults : work.checks,
    wasChecked: isOpened && (!isApprovedNow || shown !== undefined),
    reviewMinutes,
    failedTests: isApprovedNow ? (shown ? keptTestsOf(shown) : []) : work.tests,
    thesisPass:
      listsTests(workbook) && (isOpen || isInReview)
        ? {
            from: targetDate,
            mayAsk:
              mayFillIn && isReached(targetDate, now) && work.tests.length > 0,
            isReady: isPassReady && isSigned,
            refusal: noPass,
          }
        : undefined,
    limitations,
    releases: work.releases,
    signOffs: [
      ...rows.map((row) => studentRow(row, workbook, roles, mayFillIn)),
      supervisorRow(
        supervisor?.name,
        state,
        shown,
        isConfirmed || stored?.state === "approved"
          ? undefined
          : await whyNoSupervisor(transaction, projectId)
      ),
    ],
    reviews: reviewsOf(submissions),
    submitted:
      isInReview && last
        ? { at: last.submittedAt, by: last.submittedBy }
        : undefined,
    version: work.version,
    isComplete: work.isComplete || isPassReady,
    isReadyToSubmit: work.isComplete && isSigned,
    waitingId:
      stored?.state === "in_review" && last && !last.decision
        ? last.id
        : undefined,
    may: {
      fillIn: mayFillIn,
      checkCompleteness: await mayCheckCompleteness(transaction, {
        opened,
        phase: stored,
      }),
      decide: maySettle,
      approve:
        maySettle && allPass(work.checks) && (rules?.allowsApproval ?? true),
      openThesisOnly:
        maySettle && mayPass ? { asksUsedUp: rules.asksUsedUp } : undefined,
    },
    mayChange: {
      ask:
        isActiveNow &&
        isStudent &&
        changeRefusal(facts, workbook) === undefined,
      withdraw: isActiveNow && isStudent && isRequested,
      decide: mayDecide && isRequested,
      putBack: mayDecide && inWork !== undefined,
    },
    mayMark: {
      answer: isActiveNow && isStudent,
      decide: mayDecide && stored?.state === "approved",
    },
  }
}

// One phase of a project, for anyone on it: its screens, its checks, its release
// list, who signed and what was decided. Read at one moment, so a signature never
// goes with work the page did not show.
export async function readPhase({
  ctx: { database, actor },
  input: { projectId, workbook },
  now = new Date(),
  checkClosingFee = CLOSING_FEE_CHECK_ON,
}: {
  ctx: ActionContext
  input: { projectId: string; workbook: string }
  now?: Date
  checkClosingFee?: boolean
}): Promise<PhaseView> {
  return database.transaction(
    async (transaction) => {
      const opened = await openProject({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const phase = phaseOfRoute(opened.project.serviceTrack, workbook)

      if (!phase) {
        throw projectNotFound()
      }

      return read(transaction, actor, opened, phase, now, checkClosingFee)
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
