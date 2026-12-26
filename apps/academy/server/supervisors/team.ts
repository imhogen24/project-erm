import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { people, personProjectRoles } from "@/db/schema"
import { inboxOf } from "@/lib/email-address"

export type TeamMember = { personId: string; email: string }

// The people with a role on the project, once for each role.
export async function teamOf(
  database: Reader,
  projectId: string
): Promise<TeamMember[]> {
  return database
    .select({ personId: people.id, email: people.email })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(eq(personProjectRoles.projectId, projectId))
}

// By account or by inbox, so a second address of a member counts too.
export function isOnTeam(
  team: readonly TeamMember[],
  person: { personId: string | null; email: string }
): boolean {
  return team.some(
    (member) =>
      member.personId === person.personId ||
      inboxOf(member.email) === inboxOf(person.email)
  )
}
