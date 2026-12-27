import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq, inArray, sql } from "drizzle-orm"

import type { Database } from "@/db"
import {
  counters,
  personProjectRoles,
  projectCalendars,
  projectDetails,
  projectInvitations,
  supervisorRequests,
} from "@/db/schema"
import { proposedDates } from "@/lib/project-calendar"
import { routes } from "@/lib/project-routes"
import { calendarsOf } from "@/server/projects/calendar-rows"
import {
  agreeCalendar,
  proposeCalendar,
} from "@/server/projects/change-calendar"
import { inviteObserver, inviteStudent } from "@/server/projects/invite"
import { supervisorOn } from "@/server/projects/project-people"

import { seededProjects, type SeedProject } from "./seed-data"
import {
  sampleProject,
  workingDaysBefore,
  type GroupIds,
  type IdOf,
} from "./seed-supervisors"

type Seeded = SeedProject

// What a calendar is made from.
type WithCalendar = Pick<
  Seeded,
  "serviceTrack" | "proposedFrom" | "isAgreed" | "calendarDaysAgo"
> & {
  // The first one proposes it.
  team: readonly [{ person: { email: string } }, ...unknown[]]
  details: Pick<Seeded["details"], "defenceDate">
  supervisorAccepted?: { email: string }
}

type Ids = {
  idOf: IdOf
  groupIds: GroupIds
  // By name.
  workspaceIds: ReadonlyMap<string, string>
}

const invitationOf = async (
  database: Database,
  projectId: string,
  email: string
) => {
  const [invitation] = await database
    .select({ id: projectInvitations.id })
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, projectId),
        eq(projectInvitations.email, email)
      )
    )
    .limit(1)

  return invitation
}

// What the form holds, the team who accepted and the supervisor's invitation,
// for a project that has none of it yet. Saved together, so a seed that stopped
// halfway starts again.
async function addDetails(
  database: Database,
  projectId: string,
  project: Seeded,
  { idOf, groupIds, workspaceIds }: Ids
) {
  const [existing] = await database
    .select({ projectId: projectDetails.projectId })
    .from(projectDetails)
    .where(eq(projectDetails.projectId, projectId))

  if (existing) {
    return
  }

  const [first, ...others] = project.team
  const leader = await idOf(first.person.email)

  const members = await Promise.all(
    others.map(async ({ person, role }) => ({
      person,
      role,
      personId: await idOf(person.email),
    }))
  )

  const accepted = project.supervisorAccepted
    ? await idOf(project.supervisorAccepted.email)
    : undefined

  const { mentorAccepted } = project
  const mentorId = mentorAccepted && (await idOf(mentorAccepted.email))

  // Someone may have asked for another supervisor by hand.
  const [request] = await database
    .select()
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.projectId, projectId),
        eq(supervisorRequests.supervisorEmail, project.supervisor.email),
        inArray(supervisorRequests.status, ["waiting", "confirmed"])
      )
    )

  await database.transaction(async (transaction) => {
    await transaction.insert(projectDetails).values({
      ...project.details,
      projectId,
      workspaceId: workspaceIds.get(project.workspace)!,
      researchFirst: project.details.output === "research" ? null : false,
      teamKind: project.teamKind,
      groupId: project.group && groupIds[project.group],
    })

    const invited = { projectId, invitedBy: leader, lastSentBy: leader }

    for (const { person, role, personId } of members) {
      await transaction
        .insert(personProjectRoles)
        .values({ projectId, personId, role })
        .onConflictDoNothing()
      await transaction.insert(projectInvitations).values({
        ...invited,
        name: person.name,
        email: person.email,
        kind: "student",
        roles: [role],
        status: "accepted",
        answeredBy: personId,
        answeredAt: sql`now()`,
      })
    }

    if (mentorAccepted && mentorId) {
      await transaction
        .insert(personProjectRoles)
        .values({ projectId, personId: mentorId, role: "Mentor" })
        .onConflictDoNothing()
      await transaction.insert(projectInvitations).values({
        ...invited,
        name: mentorAccepted.name,
        email: mentorAccepted.email,
        kind: "mentor",
        status: "accepted",
        answeredBy: mentorId,
        answeredAt: sql`now()`,
      })
    }

    if (!request) {
      return
    }

    await transaction.insert(projectInvitations).values({
      ...invited,
      name: project.supervisor.name,
      email: project.supervisor.email,
      kind: "supervisor",
      title: project.supervisor.title,
      invitedAt: request.askedAt,
      lastSentAt: request.askedAt,
      ...(accepted
        ? {
            status: "accepted",
            answeredBy: accepted,
            answeredAt: request.askedAt,
          }
        : undefined),
    })

    if (accepted) {
      await transaction
        .insert(personProjectRoles)
        .values({ projectId, personId: accepted, role: "SUP" })
        .onConflictDoNothing()
    }
  })
}

// Invites who has not answered yet, as the leader would.
async function addPending(
  database: Database,
  projectId: string,
  { team, invited = {} }: Seeded,
  { idOf }: Ids
) {
  const ctx = {
    database,
    actor: await idOf(team[0].person.email),
    // Seeding never sends a real email.
    transport: createFakeTransport(),
  }

  const { student, mentor } = invited

  if (
    student &&
    !(await invitationOf(database, projectId, student.person.email))
  ) {
    await inviteStudent({
      ctx,
      input: {
        projectId,
        name: student.person.name,
        email: student.person.email,
        roles: [student.role],
      },
    })
  }

  if (mentor && !(await invitationOf(database, projectId, mentor.email))) {
    await inviteObserver({
      ctx,
      input: {
        projectId,
        name: mentor.name,
        email: mentor.email,
        kind: "mentor",
      },
    })
  }
}

// The calendar on the dates the app proposes, waiting for the supervisor.
export async function addCalendar(
  database: Database,
  projectId: string,
  {
    team,
    proposedFrom,
    details,
    serviceTrack,
    calendarDaysAgo = 0,
  }: WithCalendar,
  { idOf }: Pick<Ids, "idOf">
) {
  const [existing] = await database
    .select({ id: projectCalendars.id })
    .from(projectCalendars)
    .where(eq(projectCalendars.projectId, projectId))
    .limit(1)

  // In a database from before these samples, someone may have dropped the
  // supervisor by hand.
  if (existing || !proposedFrom || !(await supervisorOn(database, projectId))) {
    return
  }

  const { phases } = routes[serviceTrack]

  const dates = proposedDates({
    start: proposedFrom,
    defence: details.defenceDate,
    phases: phases.length,
  })

  await proposeCalendar({
    ctx: {
      database,
      actor: await idOf(team[0].person.email),
      transport: createFakeTransport(),
    },
    input: {
      projectId,
      form: {
        startDate: proposedFrom,
        dates: Object.fromEntries(
          phases.map(({ number }, index) => [number, dates[index]!])
        ),
      },
    },
    now: workingDaysBefore(calendarDaysAgo, new Date()),
  })
}

// The first sample project IDs were not given by the app's counter, so it goes on
// after the last of them, or the first new project would get one of them. Those after
// the linked project's ID do not count yet: the app gives that ID itself.
const lastOfTheFirst = Math.max(
  ...seededProjects
    .filter(({ isAfterLinked }) => !isAfterLinked)
    .map(({ requestId }) => Number(requestId.slice(-3)))
)

// A sample with a file of its own has the number of its issue. A project somebody
// makes by hand comes after all of those.
export const AFTER_EVERY_SAMPLE = 900

export async function raiseCounter(database: Database, last: number) {
  await database
    .insert(counters)
    .values({ name: "project", period: "26", value: last })
    .onConflictDoUpdate({
      target: [counters.name, counters.period],
      set: { value: sql`greatest(${counters.value}, ${last})` },
    })
}

// The supervisor agrees the calendar that waits for them, which makes the project
// ready and opens its first phase.
export async function agreeFirstCalendar(
  database: Database,
  projectId: string,
  { isAgreed, supervisorAccepted, calendarDaysAgo = 0 }: WithCalendar,
  { idOf }: Pick<Ids, "idOf">
) {
  const { open, agreed } = await calendarsOf(database, projectId)

  if (
    !isAgreed ||
    !supervisorAccepted ||
    agreed ||
    open?.status !== "proposed"
  ) {
    return
  }

  await agreeCalendar({
    ctx: {
      database,
      actor: await idOf(supervisorAccepted.email),
      transport: createFakeTransport(),
    },
    input: {
      projectId,
      seen: { calendarId: open.id, revision: open.revision },
    },
    now: workingDaysBefore(calendarDaysAgo, new Date()),
  })
}

// Each sample project's form, workspace, team, invitations and calendar. Runs
// after seedSupervisors, which makes the projects and asks for the supervisors.
// What is there already is left alone.
export async function seedProjects(
  database: Database,
  ids: Ids,
  samples: SeedProject[]
): Promise<void> {
  await raiseCounter(database, lastOfTheFirst)

  for (const project of samples) {
    const found = await sampleProject(database, project.requestId)

    if (!found) {
      continue
    }

    await addDetails(database, found.id, project, ids)
    await addPending(database, found.id, project, ids)
    await addCalendar(database, found.id, project, ids)
    await agreeFirstCalendar(database, found.id, project, ids)
  }
}
