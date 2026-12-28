import type { Reader } from "@imhogen/engine/permissions"
import { eq, inArray } from "drizzle-orm"

import { people, personProjectRoles, roles, type Role } from "@/db/schema"
import { roleNames, shortRole } from "@/lib/role-names"
import {
  everyoneOn,
  helpsFromOutside,
  isStudentRole,
  supervisorOn,
} from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

// Someone on the project, as the minutes name them.
export type MinutesPerson = {
  id: string
  name: string
  // Every role they hold there, in the order of the list.
  roles: Role[]
}

export type MinutesPeople = {
  everyone: MinutesPerson[]
  // Who may lead a meeting or have a task: the students and the confirmed supervisor.
  members: MinutesPerson[]
  students: MinutesPerson[]
  // The confirmed supervisor, who is no student.
  confirmed: MinutesPerson | undefined
  // Whoever accepted to supervise, confirmed or not.
  supervisor: MinutesPerson | undefined
  // The same, the co-supervisors and the association's mentors.
  noteTakers: MinutesPerson[]
  // Who a new draft has in its attendance: the students and whoever accepted to
  // supervise.
  team: MinutesPerson[]
}

// "Yaw Osei (CA)", "Dr. Yaw Boadu (Co-supervisor)".
export const personLabel = ({ name, roles: held }: MinutesPerson) =>
  held.length === 0 ? name : `${name} (${held.map(shortRole).join(", ")})`

// "AN — Kofi Boateng", a student as a huddle lists them.
export const memberLabel = ({ name, roles: held }: MinutesPerson) => {
  const asStudent = held.filter(isStudentRole)

  return asStudent.length === 0 ? name : `${asStudent.join(", ")} — ${name}`
}

export const rolesInFull = (held: readonly Role[]) =>
  held.map((role) => roleNames[role]).join(", ")

const placeOf = ({ roles: held }: MinutesPerson) => roles.indexOf(held[0]!)

export async function minutesPeople(
  database: Reader,
  projectId: string
): Promise<MinutesPeople> {
  const found = await everyoneOn(database, projectId)
  const supervisor = await supervisorOn(database, projectId)

  const held = await database
    .select({
      personId: personProjectRoles.personId,
      role: personProjectRoles.role,
    })
    .from(personProjectRoles)
    .where(eq(personProjectRoles.projectId, projectId))

  // The leader first, then by role, each by name.
  const everyone = found
    .map(({ id, name }) => ({
      id,
      name,
      roles: roles.filter((role) =>
        held.some((each) => each.personId === id && each.role === role)
      ),
    }))
    .toSorted((one, other) => placeOf(one) - placeOf(other))

  const confirmedId =
    supervisor &&
    (await isConfirmedSupervisor(database, {
      projectId,
      personId: supervisor.id,
    }))
      ? supervisor.id
      : undefined

  const isStudent = (person: MinutesPerson) => person.roles.some(isStudentRole)

  const isMember = (person: MinutesPerson) =>
    isStudent(person) || person.id === confirmedId

  return {
    everyone,
    members: everyone.filter(isMember),
    students: everyone.filter(isStudent),
    confirmed: everyone.find(
      (person) => person.id === confirmedId && !isStudent(person)
    ),
    supervisor: everyone.find((person) => person.id === supervisor?.id),
    noteTakers: everyone.filter(
      (person) => isMember(person) || person.roles.some(helpsFromOutside)
    ),
    team: everyone.filter(
      (person) => isStudent(person) || person.id === supervisor?.id
    ),
  }
}

// The names of people by their ID, whether or not they are still on the project.
export async function namesOf(
  database: Reader,
  ids: readonly string[]
): Promise<Map<string, string>> {
  const found =
    ids.length === 0
      ? []
      : await database
          .select({ id: people.id, name: people.name })
          .from(people)
          .where(inArray(people.id, [...new Set(ids)]))

  return new Map(found.map(({ id, name }) => [id, name]))
}
