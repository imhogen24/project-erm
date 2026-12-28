import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, inArray, isNull, max } from "drizzle-orm"

import {
  personProjectRoles,
  phaseSubmissions,
  projectInvitations,
  projects,
  supervisorReplacements,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { phaseOfRoute } from "@/lib/project-routes"
import { workingDaysWaited } from "@/lib/working-days"
import { waitingPlansOf } from "@/server/test-plan/waiting-plans"

// The projects whose supervisor accepted, each with when they did. None for one
// from before invitations were kept.
export async function acceptedSupervisors(
  database: Reader,
  projectIds: readonly string[]
): Promise<Map<string, Date | null>> {
  if (projectIds.length === 0) {
    return new Map()
  }

  const rows = await database
    .select({
      projectId: personProjectRoles.projectId,
      acceptedAt: max(projectInvitations.answeredAt),
    })
    .from(personProjectRoles)
    .leftJoin(
      projectInvitations,
      and(
        eq(projectInvitations.projectId, personProjectRoles.projectId),
        eq(projectInvitations.answeredBy, personProjectRoles.personId),
        eq(projectInvitations.kind, "supervisor"),
        eq(projectInvitations.status, "accepted")
      )
    )
    .where(
      and(
        inArray(personProjectRoles.projectId, [...projectIds]),
        eq(personProjectRoles.role, "SUP")
      )
    )
    .groupBy(personProjectRoles.projectId)

  return new Map(
    rows.map(({ projectId, acceptedAt }) => [projectId, acceptedAt])
  )
}

export type PhaseWait = {
  // Left out for a test plan that waits inside its open phase, which nobody is reminded
  // of (server/test-plan/).
  submissionId?: string
  workbook: Workbook
  // 1 for P1.
  phase: number
  // From when it counts, and how many working days that is.
  since: Date
  days: number
}

const later = (one: Date, other: Date | null | undefined) =>
  other && other > one ? other : one

// How long the phases in review of each project, and a test plan inside an open one,
// have waited for the supervisor of now, the longest first: from the day a phase was
// submitted or the plan was sent, or the day they
// accepted when that is later, so a new supervisor starts at zero. While nobody
// has accepted it counts from the submission.
export async function phaseWaits(
  database: Reader,
  projectIds: readonly string[],
  now: Date
): Promise<Map<string, PhaseWait[]>> {
  if (projectIds.length === 0) {
    return new Map()
  }

  const accepted = await acceptedSupervisors(database, projectIds)

  const submitted = await database
    .select({
      id: phaseSubmissions.id,
      projectId: phaseSubmissions.projectId,
      workbook: phaseSubmissions.workbook,
      submittedAt: phaseSubmissions.submittedAt,
      track: projects.serviceTrack,
    })
    .from(phaseSubmissions)
    .innerJoin(projects, eq(projects.id, phaseSubmissions.projectId))
    .where(
      and(
        inArray(phaseSubmissions.projectId, [...projectIds]),
        isNull(phaseSubmissions.decision)
      )
    )

  const plans = await waitingPlansOf(database, projectIds)

  const waiting = [
    ...submitted,
    ...plans.map(({ workbook, askedAt, project }) => ({
      id: undefined,
      projectId: project.id,
      workbook,
      submittedAt: askedAt,
      track: project.track,
    })),
  ]

  const waits = waiting
    .map(({ id, projectId, workbook, submittedAt, track }) => {
      const since = later(submittedAt, accepted.get(projectId))

      return {
        projectId,
        submissionId: id,
        workbook,
        // The route is fixed from the first submission on.
        phase: phaseOfRoute(track, workbook)!.number,
        since,
        days: workingDaysWaited(since, now),
      }
    })
    .toSorted(
      (one, other) =>
        one.since.getTime() - other.since.getTime() || one.phase - other.phase
    )

  return Map.groupBy(waits, ({ projectId }) => projectId)
}

// The longest of those waits as the team may count it: its days also begin again
// on the day its last "Does not answer" was refused. A refusal holds back only the
// team, so whoever decides counts by phaseWaits.
export async function silenceFor(
  database: Reader,
  projectId: string,
  now: Date
): Promise<PhaseWait | undefined> {
  const [longest] =
    (await phaseWaits(database, [projectId], now)).get(projectId) ?? []

  if (!longest) {
    return undefined
  }

  const [refused] = await database
    .select({ last: max(supervisorReplacements.endedAt) })
    .from(supervisorReplacements)
    .where(
      and(
        eq(supervisorReplacements.projectId, projectId),
        eq(supervisorReplacements.ending, "refused"),
        eq(supervisorReplacements.reason, "no_answer")
      )
    )

  const since = later(longest.since, refused?.last)

  return { ...longest, since, days: workingDaysWaited(since, now) }
}
