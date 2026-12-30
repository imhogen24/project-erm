import type { Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray } from "drizzle-orm"

import {
  accessLog,
  people,
  personProjectRoles,
  studentRoles,
  type Role,
} from "@/db/schema"

// Whether a role is one of the student team's.
export const isStudentRole = (role: Role) =>
  studentRoles.some((student) => student === role)

// Whether somebody with these roles may have work of their own on the project, and so the
// choice of Mine: the student team and the supervisor.
export const mayHaveWork = (roles: readonly Role[]) =>
  roles.some((role) => role === "SUP" || isStudentRole(role))

const outsideHelpers: readonly Role[] = ["CoSupervisor", "Mentor"]

// Whether a role helps from outside the team: a co-supervisor or an association's
// mentor. They read everything, comment and write in minutes, and decide nothing.
export const helpsFromOutside = (role: Role) => outsideHelpers.includes(role)

export type ProjectPerson = { id: string; name: string; email: string }

const columns = { id: people.id, name: people.name, email: people.email }

// The people who hold one of these roles on the project, each once.
async function holdersOf(
  database: Reader,
  projectId: string,
  roles?: readonly Role[]
): Promise<ProjectPerson[]> {
  return database
    .select(columns)
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        eq(personProjectRoles.projectId, projectId),
        roles && inArray(personProjectRoles.role, [...roles])
      )
    )
    .groupBy(people.id)
    .orderBy(asc(people.name), asc(people.id))
}

// The project's leader now. There is always one on a project made here.
export async function leaderOf(
  database: Reader,
  projectId: string
): Promise<ProjectPerson | undefined> {
  const [leader] = await holdersOf(database, projectId, ["PL"])

  return leader
}

export const studentsOn = (database: Reader, projectId: string) =>
  holdersOf(database, projectId, studentRoles)

// Those who follow the project without working on it or deciding.
export const observersAndHelpersOn = (database: Reader, projectId: string) =>
  holdersOf(database, projectId, ["Observer", ...outsideHelpers])

export const everyoneOn = (database: Reader, projectId: string) =>
  holdersOf(database, projectId)

export async function supervisorOn(
  database: Reader,
  projectId: string
): Promise<ProjectPerson | undefined> {
  const [supervisor] = await holdersOf(database, projectId, ["SUP"])

  return supervisor
}

export async function emailsOf(database: Reader, personIds: string[]) {
  return personIds.length === 0
    ? []
    : database
        .select({ id: people.id, email: people.email })
        .from(people)
        .where(inArray(people.id, personIds))
}

export async function personOf(
  database: Reader,
  personId: string
): Promise<ProjectPerson & { emailVerified: boolean }> {
  const [person] = await database
    .select({ ...columns, emailVerified: people.emailVerified })
    .from(people)
    .where(eq(people.id, personId))

  return person!
}

// One line of the engine's access log, for every role given or taken and every
// invitation.
export async function logAccess(
  transaction: Transaction,
  {
    actor,
    email,
    ...line
  }: {
    actor: string
    action:
      | "invited"
      | "invite_accepted"
      | "invite_withdrawn"
      | "roles_added"
      | "roles_removed"
    personId?: string
    email: string
    projectId: string
    roles: Role[]
  }
): Promise<void> {
  if (line.roles.length > 0) {
    await transaction
      .insert(accessLog)
      .values({ ...line, actorId: actor, email: email.toLowerCase() })
  }
}

// Gives a person exactly these roles on a project, none to take them off it,
// with a log line for what was added and one for what was removed. Returns
// whether anything changed.
export async function setRolesOn(
  transaction: Transaction,
  {
    actor,
    person,
    projectId,
    roles,
  }: {
    actor: string
    person: Pick<ProjectPerson, "id" | "email">
    projectId: string
    roles: readonly Role[]
  }
): Promise<boolean> {
  const theirs = and(
    eq(personProjectRoles.projectId, projectId),
    eq(personProjectRoles.personId, person.id)
  )

  const held = (
    await transaction
      .select({ role: personProjectRoles.role })
      .from(personProjectRoles)
      .where(theirs)
  ).map(({ role }) => role)

  const added = roles.filter((role) => !held.includes(role))
  const removed = held.filter((role) => !roles.includes(role))
  const line = { actor, personId: person.id, email: person.email, projectId }

  if (added.length > 0) {
    await transaction
      .insert(personProjectRoles)
      .values(added.map((role) => ({ projectId, personId: person.id, role })))
  }

  if (removed.length > 0) {
    await transaction
      .delete(personProjectRoles)
      .where(and(theirs, inArray(personProjectRoles.role, removed)))
  }

  await logAccess(transaction, { ...line, action: "roles_added", roles: added })
  await logAccess(transaction, {
    ...line,
    action: "roles_removed",
    roles: removed,
  })

  return added.length + removed.length > 0
}
