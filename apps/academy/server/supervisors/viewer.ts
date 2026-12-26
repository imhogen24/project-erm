import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray, notExists, or, type SQL } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"

import { people, personProjectRoles, studentRoles } from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import { isStaff } from "@/server/staff/is-staff"

import { groupsOf } from "./groups-of"
import { inboxIn } from "./inbox-in"

// Somebody who decides about supervisors, and what they may see of the projects.
export type DeciderSeen = {
  actor: string
  inbox: string
  isStaff: boolean
  // Those they are a contact of.
  groupIds: string[]
}

// Nothing for someone who is neither IMHOGEN's staff nor a contact.
export async function deciderOf({
  database,
  actor,
}: ActionContext): Promise<DeciderSeen | undefined> {
  const [staff, groups, [person]] = await Promise.all([
    isStaff(database, actor),
    groupsOf(database, actor),
    database
      .select({ email: people.email })
      .from(people)
      .where(eq(people.id, actor)),
  ])

  return person && (staff || groups.length > 0)
    ? {
        actor,
        inbox: inboxOf(person.email),
        isStaff: staff,
        groupIds: groups.map(({ id }) => id),
      }
    : undefined
}

// Holds for the projects this person holds no role on, by account or by inbox.
export function notOnTeam(
  database: Reader,
  projectId: AnyPgColumn,
  { actor, inbox }: Pick<DeciderSeen, "actor" | "inbox">
): SQL {
  return notExists(
    database
      .select({ personId: personProjectRoles.personId })
      .from(personProjectRoles)
      .innerJoin(people, eq(people.id, personProjectRoles.personId))
      .where(
        and(
          eq(personProjectRoles.projectId, projectId),
          or(eq(people.id, actor), eq(inboxIn(people.email), inbox))
        )
      )
  )
}

// The students of each project by name, and nothing else about them.
export async function studentsOf(database: Reader, projectIds: string[]) {
  const rows = await database
    .select({
      projectId: personProjectRoles.projectId,
      name: people.name,
    })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        inArray(personProjectRoles.projectId, projectIds),
        inArray(personProjectRoles.role, [...studentRoles])
      )
    )
    // Once each, however many roles they hold.
    .groupBy(personProjectRoles.projectId, people.id, people.name)
    .orderBy(asc(people.name), asc(people.id))

  return (projectId: string) =>
    rows.filter((row) => row.projectId === projectId).map(({ name }) => name)
}
