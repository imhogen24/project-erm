import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm"

import {
  people,
  personProjectRoles,
  phaseChangeRequests,
  phaseMarks,
  phaseSubmissions,
  projectPhases,
  projects,
  type ServiceTrack,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import { resultName } from "@/lib/phase-results"
import type { SupervisorsDecision } from "@/lib/phase-state"
import { dayOf } from "@/lib/project-calendar"
import type { WaitingPlan } from "@/lib/test-plan"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import type { WaitingThesis } from "@/lib/thesis-shown"
import { waitedText } from "@/lib/working-days"
import { targetDateOf } from "@/server/projects/calendar-rows"
import { projectNotFound } from "@/server/projects/project-errors"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { waitingPlansOf } from "@/server/test-plan/waiting-plans"
import {
  countWaitingTheses,
  handedTheses,
  type HandedThesis,
  waitingTheses,
} from "@/server/thesis/waiting-theses"

import { recordsOf, resultOf, screensOf } from "./phase-work"
import { shownChange, type ShownChange } from "./read-marks"

const DECIDED_SHOWN = 20

type OfProject = {
  id: string
  project: { id: string; name: string; code: string }
  phase: Phase
}

export type WaitingReview = OfProject & {
  submittedAt: Date
  submittedBy: string
  // How long it has waited, such as "2 working days".
  waited: string
  targetDate?: string
  isLate: boolean
  // The bad result its screens say, such as "Not enough evidence".
  result?: string
  // Whether the team asked for a thesis-only pass because tests still fail.
  asksThesisOnly: boolean
}

export type WaitingChange = OfProject & {
  reason: string
  askedAt: Date
  askedBy: string
  waited: string
}

// What a team checked in an approved phase that used data which changed.
export type WaitingMark = OfProject & {
  changes: ShownChange[]
  answer: string
  answeredAt: Date
  answeredBy: string
  waited: string
}

export type DecidedReview = OfProject & {
  decision:
    SupervisorsDecision | "thesis_only" | "change_approved" | "change_rejected"
  decidedAt: Date
}

async function supervisedBy(database: Reader, actor: string) {
  const rows = await database
    .select({ projectId: personProjectRoles.projectId })
    .from(personProjectRoles)
    .where(
      and(
        eq(personProjectRoles.personId, actor),
        eq(personProjectRoles.role, "SUP")
      )
    )

  return rows.map(({ projectId }) => projectId)
}

const project = {
  id: projects.id,
  name: projects.name,
  code: projects.requestId,
  track: projects.serviceTrack,
}

export type Confirms = (projectId: string) => Promise<boolean>

// Whether this person is the confirmed supervisor of a project now, asked once for each
// project however many rows are about it.
export function confirmsFor(database: Reader, actor: string): Confirms {
  const asked = new Map<string, Promise<boolean>>()

  return (projectId) => {
    const answer =
      asked.get(projectId) ??
      isConfirmedSupervisor(database, { projectId, personId: actor })

    asked.set(projectId, answer)

    return answer
  }
}

// Only the rows of projects this person is the confirmed supervisor of now.
async function whereConfirmed<Row extends { project: { id: string } }>(
  confirms: Confirms,
  rows: Row[]
): Promise<Row[]> {
  const confirmed = await Promise.all(
    rows.map((row) => confirms(row.project.id))
  )

  return rows.filter((_, index) => confirmed[index])
}

// The submissions that wait for this supervisor, the oldest first: of the
// projects they are confirmed on, and not of one that is closed.
async function waitingFor(
  database: Reader,
  confirms: Confirms,
  supervised: string[]
) {
  const rows =
    supervised.length === 0
      ? []
      : await database
          .select({
            id: phaseSubmissions.id,
            workbook: phaseSubmissions.workbook,
            submittedAt: phaseSubmissions.submittedAt,
            submittedBy: people.name,
            asksThesisOnly: phaseSubmissions.asksThesisOnly,
            project,
          })
          .from(phaseSubmissions)
          .innerJoin(projects, eq(projects.id, phaseSubmissions.projectId))
          .innerJoin(people, eq(people.id, phaseSubmissions.submittedBy))
          .where(
            and(
              inArray(phaseSubmissions.projectId, supervised),
              isNull(phaseSubmissions.decision),
              eq(projects.status, "active")
            )
          )
          .orderBy(asc(phaseSubmissions.submittedAt), asc(phaseSubmissions.id))

  return whereConfirmed(confirms, rows)
}

// The change requests that wait for this supervisor, by the same rules.
async function changesFor(
  database: Reader,
  confirms: Confirms,
  supervised: string[]
) {
  const rows =
    supervised.length === 0
      ? []
      : await database
          .select({
            id: phaseChangeRequests.id,
            workbook: phaseChangeRequests.workbook,
            reason: phaseChangeRequests.reason,
            askedAt: phaseChangeRequests.requestedAt,
            askedBy: people.name,
            project,
          })
          .from(phaseChangeRequests)
          .innerJoin(projects, eq(projects.id, phaseChangeRequests.projectId))
          .innerJoin(people, eq(people.id, phaseChangeRequests.requestedBy))
          .where(
            and(
              inArray(phaseChangeRequests.projectId, supervised),
              eq(phaseChangeRequests.status, "requested"),
              eq(projects.status, "active")
            )
          )
          .orderBy(
            asc(phaseChangeRequests.requestedAt),
            asc(phaseChangeRequests.id)
          )

  return whereConfirmed(confirms, rows)
}

// The answers about changed data that wait for this supervisor, by the same rules. One
// on a phase that is open, or in review, waits for the review of that phase.
async function marksFor(
  database: Reader,
  confirms: Confirms,
  supervised: string[]
) {
  const rows =
    supervised.length === 0
      ? []
      : await database
          .select({
            id: phaseMarks.id,
            workbook: phaseMarks.workbook,
            changes: phaseMarks.changes,
            answer: phaseMarks.answer,
            answeredAt: phaseMarks.answeredAt,
            answeredBy: people.name,
            project,
          })
          .from(phaseMarks)
          .innerJoin(projects, eq(projects.id, phaseMarks.projectId))
          .innerJoin(
            projectPhases,
            and(
              eq(projectPhases.projectId, phaseMarks.projectId),
              eq(projectPhases.workbook, phaseMarks.workbook)
            )
          )
          .innerJoin(people, eq(people.id, phaseMarks.answeredBy))
          .where(
            and(
              inArray(phaseMarks.projectId, supervised),
              isNotNull(phaseMarks.answeredAt),
              isNull(phaseMarks.closedAt),
              eq(projectPhases.state, "approved"),
              eq(projects.status, "active")
            )
          )
          .orderBy(asc(phaseMarks.answeredAt), asc(phaseMarks.id))

  return whereConfirmed(confirms, rows)
}

// The theses in which a chapter or an answer may wait for this supervisor, each project
// once.
const thesesFor = async (
  database: Reader,
  confirms: Confirms,
  supervised: string[]
): Promise<HandedThesis[]> =>
  whereConfirmed(confirms, await handedTheses(database, supervised))

// The test plans that wait for this supervisor, each inside its open phase.
const plansFor = async (
  database: Reader,
  confirms: Confirms,
  supervised: string[]
) => whereConfirmed(confirms, await waitingPlansOf(database, supervised))

// Everything that waits for this supervisor, as it is stored: what /reviews lists, and
// the inbox beside it.
export async function waitingRowsOf(
  database: Reader,
  confirms: Confirms,
  supervised: string[]
) {
  const [phases, changes, marks, plans, theses] = await Promise.all([
    waitingFor(database, confirms, supervised),
    changesFor(database, confirms, supervised),
    marksFor(database, confirms, supervised),
    plansFor(database, confirms, supervised),
    thesesFor(database, confirms, supervised).then((handed) =>
      waitingTheses(database, handed)
    ),
  ])

  return { phases, changes, marks, plans, theses }
}

// Whether the person supervises any project, and how many phases, change requests,
// answers about changed data, test plans and theses wait for them: what the menu shows.
export async function countReviews({
  ctx: { database, actor },
}: {
  ctx: ActionContext
}): Promise<{ supervises: boolean; waiting: number }> {
  const supervised = await supervisedBy(database, actor)
  const confirms = confirmsFor(database, actor)

  const [phases, changes, marks, plans, theses] = await Promise.all([
    waitingFor(database, confirms, supervised),
    changesFor(database, confirms, supervised),
    marksFor(database, confirms, supervised),
    plansFor(database, confirms, supervised),
    thesesFor(database, confirms, supervised).then((handed) =>
      countWaitingTheses(database, handed)
    ),
  ])

  return {
    supervises: supervised.length > 0,
    waiting:
      phases.length + changes.length + marks.length + plans.length + theses,
  }
}

// The bad result a phase in review says, which nobody can change meanwhile.
async function resultIn(
  database: Reader,
  {
    project: { id: projectId, track },
    workbook,
  }: { project: { id: string; track: ServiceTrack }; workbook: Workbook }
): Promise<string | undefined> {
  if (!gateOf(workbook).result) {
    return undefined
  }

  const found = resultOf(
    workbook,
    await recordsOf(database, { projectId, track, workbook }),
    screensOf({ track, workbook })
  )

  return found && resultName(found.result)
}

// What was decided last in these projects: the phases and the requests to change
// one. A request that was withdrawn was not decided, nor was a review that ended as
// an earlier version was put back.
async function decidedIn(database: Reader, supervised: string[]) {
  const phases = await database
    .select({
      id: phaseSubmissions.id,
      workbook: phaseSubmissions.workbook,
      decision: phaseSubmissions.decision,
      isThesisOnly: phaseSubmissions.isThesisOnly,
      decidedAt: phaseSubmissions.decidedAt,
      project,
    })
    .from(phaseSubmissions)
    .innerJoin(projects, eq(projects.id, phaseSubmissions.projectId))
    .where(
      and(
        inArray(phaseSubmissions.projectId, supervised),
        inArray(phaseSubmissions.decision, ["approved", "sent_back"])
      )
    )
    .orderBy(desc(phaseSubmissions.decidedAt), desc(phaseSubmissions.id))
    .limit(DECIDED_SHOWN)

  const changes = await database
    .select({
      id: phaseChangeRequests.id,
      workbook: phaseChangeRequests.workbook,
      status: phaseChangeRequests.status,
      decidedAt: phaseChangeRequests.decidedAt,
      project,
    })
    .from(phaseChangeRequests)
    .innerJoin(projects, eq(projects.id, phaseChangeRequests.projectId))
    .where(
      and(
        inArray(phaseChangeRequests.projectId, supervised),
        inArray(phaseChangeRequests.status, [
          "approved",
          "applied",
          "put_back",
          "rejected",
        ])
      )
    )
    .orderBy(desc(phaseChangeRequests.decidedAt), desc(phaseChangeRequests.id))
    .limit(DECIDED_SHOWN)

  // The queries ask only for decided ones, and the database refuses one without
  // its time.
  return [
    ...phases.map(({ decision, isThesisOnly, decidedAt, ...row }) => ({
      ...row,
      decision: isThesisOnly
        ? ("thesis_only" as const)
        : decision === "approved"
          ? ("approved" as const)
          : ("sent_back" as const),
      decidedAt: decidedAt!,
    })),
    ...changes.map(({ status, decidedAt, ...row }) => ({
      ...row,
      decision:
        status === "rejected"
          ? ("change_rejected" as const)
          : ("change_approved" as const),
      decidedAt: decidedAt!,
    })),
  ]
    .toSorted(
      (one, other) => other.decidedAt.getTime() - one.decidedAt.getTime()
    )
    .slice(0, DECIDED_SHOWN)
}

// A row with its phase, whose route is fixed from the first submission on.
const withPhase = <
  Row extends {
    workbook: Workbook
    project: OfProject["project"] & { track: ServiceTrack }
  },
>({
  workbook,
  project: { track, ...of },
  ...row
}: Row) => ({ ...row, project: of, phase: phaseOfRoute(track, workbook)! })

// Every phase, change request, answer about changed data and test plan that waits for a
// supervisor and what was decided last, from all their teams. Refused, as a page that is not there, for whoever
// supervises none.
export async function listReviews({
  ctx: { database, actor },
  now = new Date(),
}: {
  ctx: ActionContext
  now?: Date
}): Promise<{
  waiting: WaitingReview[]
  changes: WaitingChange[]
  marks: WaitingMark[]
  plans: WaitingPlan[]
  theses: (WaitingThesis & { waited: string })[]
  decided: DecidedReview[]
}> {
  const supervised = await supervisedBy(database, actor)

  if (supervised.length === 0) {
    throw projectNotFound()
  }

  const {
    phases: waiting,
    changes,
    marks,
    plans,
    theses,
  } = await waitingRowsOf(database, confirmsFor(database, actor), supervised)

  return {
    waiting: await Promise.all(
      waiting.map(async (each) => {
        const row = withPhase(each)

        const targetDate = await targetDateOf(
          database,
          row.project.id,
          row.phase.number
        )

        return {
          ...row,
          result: await resultIn(database, each),
          waited: waitedText(row.submittedAt, now),
          targetDate,
          isLate: targetDate !== undefined && targetDate < dayOf(now),
        }
      })
    ),
    changes: changes
      .map(withPhase)
      .map((row) => ({ ...row, waited: waitedText(row.askedAt, now) })),
    // The query asks only for answered ones, and the database refuses an answer
    // without its time.
    marks: marks.map(withPhase).map((row) => ({
      ...row,
      changes: row.changes.map(shownChange),
      answer: row.answer!,
      answeredAt: row.answeredAt!,
      waited: waitedText(row.answeredAt!, now),
    })),
    plans: plans
      .map(withPhase)
      .map((row) => ({ ...row, waited: waitedText(row.askedAt, now) })),
    theses: theses.map((row) => ({
      ...row,
      waited: waitedText(row.since, now),
    })),
    decided: (await decidedIn(database, supervised)).map(withPhase),
  }
}
