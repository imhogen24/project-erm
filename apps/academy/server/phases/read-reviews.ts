import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm"

import {
  people,
  personProjectRoles,
  phaseSubmissions,
  projects,
} from "@/db/schema"
import type { ReviewDecision } from "@/lib/phase-state"
import { dayOf } from "@/lib/project-calendar"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import { waitedText } from "@/lib/working-days"
import { calendarsOf, datesOf } from "@/server/projects/calendar-rows"
import { projectNotFound } from "@/server/projects/project-errors"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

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
}

export type DecidedReview = OfProject & {
  decision: ReviewDecision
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

// The submissions that wait for this supervisor, the oldest first: of the
// projects they are confirmed on, and not of one that is closed.
async function waitingFor(
  database: Reader,
  actor: string,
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

  const confirmed = await Promise.all(
    rows.map((row) =>
      isConfirmedSupervisor(database, {
        projectId: row.project.id,
        personId: actor,
      })
    )
  )

  return rows.filter((_, index) => confirmed[index])
}

// Whether the person supervises any project, and how many phases wait for them:
// what the menu shows.
export async function countReviews({
  ctx: { database, actor },
}: {
  ctx: ActionContext
}): Promise<{ supervises: boolean; waiting: number }> {
  const supervised = await supervisedBy(database, actor)

  return {
    supervises: supervised.length > 0,
    waiting: (await waitingFor(database, actor, supervised)).length,
  }
}

async function targetOf(database: Reader, projectId: string, phase: Phase) {
  const { agreed } = await calendarsOf(database, projectId)

  return agreed && (await datesOf(database, agreed.id)).get(phase.number)
}

// Every phase that waits for a supervisor and what was decided last, from all
// their teams. Refused, as a page that is not there, for whoever supervises none.
export async function listReviews({
  ctx: { database, actor },
  now = new Date(),
}: {
  ctx: ActionContext
  now?: Date
}): Promise<{ waiting: WaitingReview[]; decided: DecidedReview[] }> {
  const supervised = await supervisedBy(database, actor)

  if (supervised.length === 0) {
    throw projectNotFound()
  }

  const waiting = await waitingFor(database, actor, supervised)

  const decided = await database
    .select({
      id: phaseSubmissions.id,
      workbook: phaseSubmissions.workbook,
      decision: phaseSubmissions.decision,
      decidedAt: phaseSubmissions.decidedAt,
      project,
    })
    .from(phaseSubmissions)
    .innerJoin(projects, eq(projects.id, phaseSubmissions.projectId))
    .where(
      and(
        inArray(phaseSubmissions.projectId, supervised),
        isNotNull(phaseSubmissions.decision)
      )
    )
    .orderBy(desc(phaseSubmissions.decidedAt), desc(phaseSubmissions.id))
    .limit(DECIDED_SHOWN)

  return {
    waiting: await Promise.all(
      waiting.map(async ({ workbook, project: { track, ...of }, ...row }) => {
        // The route is fixed from the first submission on.
        const phase = phaseOfRoute(track, workbook)!
        const targetDate = await targetOf(database, of.id, phase)

        return {
          ...row,
          project: of,
          phase,
          waited: waitedText(row.submittedAt, now),
          targetDate,
          isLate: targetDate !== undefined && targetDate < dayOf(now),
        }
      })
    ),
    decided: decided.map(
      ({ id, workbook, project: { track, ...of }, ...row }) => ({
        id,
        project: of,
        phase: phaseOfRoute(track, workbook)!,
        // The query asks only for decided ones, and the database refuses one
        // without its time.
        decision: row.decision!,
        decidedAt: row.decidedAt!,
      })
    ),
  }
}
