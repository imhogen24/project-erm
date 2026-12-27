import { createFakeTransport } from "@imhogen/engine/email"
import { systemActor } from "@imhogen/engine/system"
import { and, eq, isNull } from "drizzle-orm"

import type { Database } from "@/db"
import {
  personProjectRoles,
  projects,
  supervisorContacts,
  supervisorGroups,
  supervisorLog,
  supervisorRequests,
} from "@/db/schema"
import { MOVE_AFTER_WORKING_DAYS, workingDaysWaited } from "@/lib/working-days"
import { addToList } from "@/server/supervisors/add-to-list"
import { askForSupervisor } from "@/server/supervisors/ask-for-supervisor"
import { decideRequest } from "@/server/supervisors/decide-request"
import { moveRequestToImhogen } from "@/server/supervisors/move-request"

import { withSamples } from "./all-samples"
import { seededBy, seededGroups, type SeedProject } from "./seed-data"

export type IdOf = (email: string) => Promise<string>

export type GroupIds = Record<keyof typeof seededGroups, string>

const DAY_MS = 24 * 60 * 60 * 1000

// The last weekday from which `days` working days have passed by `now`.
export function workingDaysBefore(days: number, now: Date): Date {
  let time = now

  while (
    workingDaysWaited(time, now) < days ||
    (days > 0 && [0, 6].includes(time.getUTCDay()))
  ) {
    time = new Date(time.getTime() - DAY_MS)
  }

  return time
}

// The department and the association with their contact and list, unless they
// are there already. Returns each one's id.
async function addGroups(database: Database, idOf: IdOf) {
  const actor = await idOf(seededBy.email)

  const add = async ({
    group,
    contact,
    listed,
  }: (typeof seededGroups)[keyof typeof seededGroups]) => {
    const [existing] = await database
      .select({ id: supervisorGroups.id })
      .from(supervisorGroups)
      .where(
        group.kind === "department"
          ? and(
              eq(supervisorGroups.university, group.university),
              eq(supervisorGroups.department, group.department)
            )
          : eq(supervisorGroups.name, group.name)
      )

    if (existing) {
      return existing.id
    }

    const contactId = await idOf(contact.person.email)
    const listedBy = await idOf(listed.addedBy.email)

    return database.transaction(async (transaction) => {
      const values =
        group.kind === "department"
          ? { ...group, emailDomains: [...group.emailDomains] }
          : group

      const [made] = await transaction
        .insert(supervisorGroups)
        .values({ ...values, createdBy: actor })
        .returning({ id: supervisorGroups.id })

      const groupId = made!.id

      const known = {
        name: contact.person.name,
        email: contact.person.email,
        position: contact.position,
        howChecked: contact.howChecked,
      }

      await transaction
        .insert(supervisorContacts)
        .values({ ...known, groupId, addedBy: actor })
      await transaction.insert(supervisorLog).values([
        { groupId, actorId: actor, action: "group_added", newValue: values },
        {
          groupId,
          actorId: actor,
          action: "contact_added",
          personId: contactId,
          newValue: known,
        },
      ])
      await addToList({
        ctx: { transaction, actor: listedBy },
        input: { ...listed, groupId },
      })

      return groupId
    })
  }

  return {
    knustMechanical: await add(seededGroups.knustMechanical),
    mechEngAssociation: await add(seededGroups.mechEngAssociation),
  }
}

// The sample project with this ID. None when a project someone made by hand has the
// ID, which then is left alone.
export async function sampleProject(database: Database, requestId: string) {
  const sample = withSamples().projects.find(
    (each) => each.requestId === requestId
  )

  const [found] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, requestId))

  return found?.name === sample?.name ? found : undefined
}

// The project with its team, unless its ID is there already. The rows are inserted,
// because createProject takes neither a closed route nor a fixed project ID.
// What its form holds and who is invited follow in seed-projects.ts.
async function addProject(
  database: Database,
  { requestId, name, serviceTrack, team, leaderAlso = [] }: SeedProject,
  idOf: IdOf
) {
  const [{ person: leader }] = team

  const members = await Promise.all(
    [...team, ...leaderAlso.map((role) => ({ person: leader, role }))].map(
      async ({ person, role }) => ({
        personId: await idOf(person.email),
        role,
      })
    )
  )

  return database.transaction(async (transaction) => {
    const [added] = await transaction
      .insert(projects)
      .values({ requestId, name, serviceTrack })
      .onConflictDoNothing({ target: projects.requestId })
      .returning({ id: projects.id })

    if (added) {
      await transaction
        .insert(personProjectRoles)
        .values(members.map((member) => ({ ...member, projectId: added.id })))

      return added.id
    }

    return undefined
  })
}

// The supervisor confirmed by hand on the day they were asked for. One who does not
// wait any more was decided by an earlier seed, or by someone.
async function confirmAsked(
  database: Database,
  projectId: string,
  { confirmedBy, supervisor }: SeedProject,
  idOf: IdOf
) {
  const [waiting] = await database
    .select({ id: supervisorRequests.id, askedAt: supervisorRequests.askedAt })
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.projectId, projectId),
        eq(supervisorRequests.supervisorEmail, supervisor.email),
        eq(supervisorRequests.status, "waiting")
      )
    )

  if (waiting && confirmedBy) {
    await decideRequest({
      ctx: {
        database,
        actor: await idOf(confirmedBy.email),
        // Seeding never sends a real email.
        transport: createFakeTransport(),
      },
      input: { requestId: waiting.id, decision: "confirm" },
      now: waiting.askedAt,
    })
  }
}

// The groups, the projects and one supervisor request each, made as the app
// makes them, at a time some working days before the first seed. A project that
// ever had a request is left alone, so what someone decided by hand stays.
// Returns the groups' ids.
export async function seedSupervisors(
  database: Database,
  idOf: IdOf,
  samples: SeedProject[],
  now = new Date()
): Promise<GroupIds> {
  const groupIds = await addGroups(database, idOf)
  // Seeding never sends a real email.
  const transport = createFakeTransport()

  for (const project of samples) {
    const projectId =
      (await addProject(database, project, idOf)) ??
      (await sampleProject(database, project.requestId))?.id

    if (!projectId) {
      continue
    }

    const [asked] = await database
      .select({ id: supervisorRequests.id })
      .from(supervisorRequests)
      .where(eq(supervisorRequests.projectId, projectId))
      .limit(1)

    if (!asked) {
      await askForSupervisor({
        ctx: {
          database,
          actor: await idOf(project.team[0].person.email),
          transport,
        },
        input: {
          name: project.supervisor.name,
          email: project.supervisor.email,
          phone: project.supervisor.phone,
          projectId,
          teamKind: project.teamKind,
          groupId: project.group && groupIds[project.group],
        },
        now: workingDaysBefore(project.askedDaysAgo, now),
      })
    }

    if (project.confirmedBy) {
      await confirmAsked(database, projectId, project, idOf)
    }

    // One that waited too long went to IMHOGEN on the day the limit passed. Also
    // for a seed that stopped halfway: moving twice does nothing. It goes by the
    // request's own age, because someone may have asked again since.
    if (project.askedDaysAgo >= MOVE_AFTER_WORKING_DAYS) {
      const [waiting] = await database
        .select({
          id: supervisorRequests.id,
          askedAt: supervisorRequests.askedAt,
        })
        .from(supervisorRequests)
        .where(
          and(
            eq(supervisorRequests.projectId, projectId),
            isNull(supervisorRequests.movedAt),
            eq(supervisorRequests.status, "waiting")
          )
        )

      const waited = waiting ? workingDaysWaited(waiting.askedAt, now) : 0

      if (waiting && waited >= MOVE_AFTER_WORKING_DAYS) {
        await moveRequestToImhogen({
          ctx: { database, actor: systemActor, transport },
          input: { requestId: waiting.id, reason: "no_answer" },
          now: workingDaysBefore(waited - MOVE_AFTER_WORKING_DAYS, now),
        })
      }
    }
  }

  return groupIds
}
