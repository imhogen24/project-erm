import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { and, desc, eq } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type { CheckResult } from "@/db/project-lists"
import {
  people,
  phaseChangeRequests,
  phaseSubmissions,
  type PhaseChangeRequest,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import { changeRefusal, heldBy } from "@/lib/phase-changes"
import { signerTitle, type SigningRole } from "@/lib/phase-signers"
import {
  shownState,
  type ReviewDecision,
  type ShownPhaseState,
} from "@/lib/phase-state"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import { calendarsOf, datesOf } from "@/server/projects/calendar-rows"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole, supervisorOn } from "@/server/projects/project-people"
import {
  isActive,
  openProject,
  type OpenedProject,
} from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { nobodyIs, SCREENS_NOT_READY } from "./phase-errors"
import {
  rowsOf,
  signaturesOf,
  signingHolders,
  type RowSignature,
} from "./phase-signatures"
import { workOf, type ReleaseAnswer, type ScreenWork } from "./phase-work"
import { changeFacts } from "./read-changes"
import { whyNoSupervisor } from "./why-no-supervisor"

// How a row of the sign-off is decided, as the sheet's list has it.
export type SignOffDecision = "Pending" | "Approved" | "Revision Required"

export type SignOffRow = {
  key: string
  role: string
  names: string[]
  signsFor: string
  decision: SignOffDecision
  // Signed, and the work changed since.
  isChanged: boolean
  date?: Date
  comment?: string
  // Why nobody can sign or decide it now.
  problem?: string
  // The role this person may sign it for, while it still needs a signature.
  signAs?: SigningRole
}

export type Review = {
  id: string
  submittedAt: Date
  submittedBy: string
  decision: ReviewDecision
  decidedAt: Date
  decidedBy: string
  comment?: string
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
    | { kind: "project_closed" }
}

export type PhaseView = {
  opened: OpenedProject
  phase: Phase
  state: ShownPhaseState
  // The number of the approved work, 1 until it was changed.
  approvedVersion: number
  // Why another phase stops this one from being submitted, or from being approved.
  held: string[]
  // The newest first. The first one may wait.
  changes: PhaseChange[]
  targetDate?: string
  screens: ScreenWork[]
  // Said in place of the screens while none is built.
  noScreens?: string
  checks: CheckResult[]
  releases: ReleaseAnswer[]
  signOffs: SignOffRow[]
  reviews: Review[]
  // The work as this page shows it, sent along with a signature.
  version: string
  // Every point but the signatures holds, so it can be signed.
  isComplete: boolean
  isReadyToSubmit: boolean
  // The submission that waits for a decision.
  waitingId?: string
  // What this person may do, all none on a closed project.
  may: { fillIn: boolean; decide: boolean }
  // The same, about a change to the phase once it is approved.
  mayChange: { ask: boolean; withdraw: boolean; decide: boolean }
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
  screens: readonly { toolId: string; name: string }[]
): Promise<PhaseChange[]> {
  const asker = alias(people, "asker")
  const decider = alias(people, "decider")

  const rows = await transaction
    .select({
      request: phaseChangeRequests,
      askedBy: asker.name,
      decidedBy: decider.name,
    })
    .from(phaseChangeRequests)
    .innerJoin(asker, eq(asker.id, phaseChangeRequests.requestedBy))
    .leftJoin(decider, eq(decider.id, phaseChangeRequests.decidedBy))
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

  return rows.map(({ request, askedBy, decidedBy }) => ({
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
    result: resultOf(request),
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
    // An applied one was approved first.
    as: status === "applied" ? "approved" : status,
    at: decidedAt,
    by,
    reason: rejectionReason ?? undefined,
  }
}

function resultOf({
  status,
  appliedVersion,
  appliedAt,
  endedByClosing,
}: PhaseChangeRequest): PhaseChange["result"] {
  if (status === "approved") {
    return { kind: "open" }
  }

  if (appliedVersion && appliedAt) {
    return { kind: "approved", version: appliedVersion, at: appliedAt }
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
              comment: comment ?? undefined,
            },
          ]
        : []
  )

function studentRow(
  { roles, holders, signed }: RowSignature,
  workbook: Workbook,
  myRoles: readonly string[],
  mayFillIn: boolean
): SignOffRow {
  const { signsFor } = gateOf(workbook)
  const counts = signed?.counts === true

  return {
    key: roles.join("-"),
    role: signerTitle(roles),
    // Whoever signed, also once they left the team.
    names: signed && counts ? [signed.name] : holders,
    signsFor: roles.flatMap((role) => signsFor[role] ?? [])[0] ?? "-",
    decision: counts ? "Approved" : "Pending",
    isChanged: signed !== undefined && !counts,
    date: counts ? signed.signedAt : undefined,
    comment: (counts && signed.comment) || undefined,
    problem: mayFillIn && holders.length === 0 ? nobodyIs(roles) : undefined,
    signAs:
      mayFillIn && !counts
        ? roles.find((role) => myRoles.includes(role))
        : undefined,
  }
}

function supervisorRow(
  name: string | undefined,
  state: ShownPhaseState,
  last: Submission | undefined,
  problem: string | undefined
): SignOffRow {
  const decided =
    last && (state === "sent_back" || state === "approved") ? last : undefined

  return {
    key: "SUP",
    role: "SUP Supervisor",
    names: [decided?.decidedBy ?? name].flatMap((each) => each ?? []),
    signsFor: "-",
    decision:
      state === "approved"
        ? "Approved"
        : state === "sent_back"
          ? "Revision Required"
          : "Pending",
    isChanged: false,
    date: decided?.decidedAt ?? undefined,
    comment: decided?.comment ?? undefined,
    problem,
  }
}

async function read(
  transaction: Transaction,
  actor: string,
  opened: OpenedProject,
  phase: Phase
): Promise<PhaseView> {
  const { project, roles } = opened
  const projectId = project.id
  const { workbook } = phase

  const facts = await changeFacts(transaction, project)
  const stored = facts.phases.find((each) => each.workbook === workbook)

  const inWork = facts.openChanges.find(
    (change) => change.workbook === workbook && change.status === "approved"
  )

  const submissions = await submissionsOf(transaction, projectId, workbook)
  const [last] = submissions
  const state = shownState(stored?.state, last, inWork?.decidedAt)
  const isOpen = stored?.state === "open"

  const work = await workOf(
    transaction,
    { projectId, track: project.serviceTrack, workbook },
    { isOpened: stored !== undefined }
  )

  // A phase in review or approved shows the signatures that went with it, which
  // the work did not change since: nobody could.
  const signatures = await signaturesOf(
    transaction,
    { projectId, workbook },
    isOpen ? undefined : last?.id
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

  const { agreed } = await calendarsOf(transaction, projectId)
  const dates = agreed && (await datesOf(transaction, agreed.id))
  const isActiveNow = isActive(project)
  const isStudent = roles.some(isStudentRole)
  const mayFillIn = isActiveNow && isStudent && isOpen

  const mayDecide =
    isActiveNow &&
    !isStudent &&
    roles.includes("SUP") &&
    isConfirmed &&
    supervisor.id === actor

  const held =
    isActiveNow && (stored?.state === "open" || stored?.state === "in_review")
      ? heldBy(facts, workbook, isOpen ? "submit" : "approve")
      : []

  const changes = await changesOf(
    transaction,
    projectId,
    workbook,
    work.screens
  )

  const isRequested = changes[0] !== undefined && !changes[0].decided

  return {
    opened,
    phase,
    state,
    approvedVersion: stored?.version ?? 1,
    held,
    changes,
    targetDate: dates?.get(phase.number),
    screens: work.screens,
    noScreens: work.screens.length === 0 ? SCREENS_NOT_READY : undefined,
    // What the approval was based on, whatever a limit says now.
    checks:
      stored?.state === "approved" && last ? last.checkResults : work.checks,
    releases: work.releases,
    signOffs: [
      ...rows.map((row) => studentRow(row, workbook, roles, mayFillIn)),
      supervisorRow(
        supervisor?.name,
        state,
        last,
        isConfirmed || stored?.state === "approved"
          ? undefined
          : await whyNoSupervisor(transaction, projectId)
      ),
    ],
    reviews: reviewsOf(submissions),
    version: work.version,
    isComplete: work.isComplete,
    isReadyToSubmit:
      work.isComplete &&
      isConfirmed &&
      held.length === 0 &&
      rows.every(({ holders, signed }) => holders.length > 0 && signed?.counts),
    waitingId:
      stored?.state === "in_review" && last && !last.decision
        ? last.id
        : undefined,
    may: {
      fillIn: mayFillIn,
      decide: mayDecide && stored?.state === "in_review",
    },
    mayChange: {
      ask:
        isActiveNow &&
        isStudent &&
        changeRefusal(facts, workbook) === undefined,
      withdraw: isActiveNow && isStudent && isRequested,
      decide: mayDecide && isRequested,
    },
  }
}

// One phase of a project, for anyone on it: its screens, its checks, its release
// list, who signed and what was decided. Read at one moment, so a signature never
// goes with work the page did not show.
export async function readPhase({
  ctx: { database, actor },
  input: { projectId, workbook },
}: {
  ctx: ActionContext
  input: { projectId: string; workbook: string }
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

      return read(transaction, actor, opened, phase)
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
