import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, isNull, sql } from "drizzle-orm"

import { people, supervisorContacts, supervisorGroups } from "@/db/schema"
import type { ContactSetUp } from "@/lib/account-details"

export type Group = typeof supervisorGroups.$inferSelect

// The groups this person is a contact of now, the first one they were added to
// first. They are the contact because they are signed in with its email,
// confirmed: nothing else makes them one.
export async function groupsOf(
  database: Reader,
  personId: string
): Promise<Group[]> {
  const found = await database
    .select({ group: supervisorGroups })
    .from(supervisorContacts)
    .innerJoin(
      people,
      and(
        sql`lower(${people.email}) = ${supervisorContacts.email}`,
        eq(people.emailVerified, true)
      )
    )
    .innerJoin(
      supervisorGroups,
      eq(supervisorGroups.id, supervisorContacts.groupId)
    )
    .where(and(eq(people.id, personId), isNull(supervisorContacts.removedAt)))
    .orderBy(asc(supervisorContacts.addedAt), asc(supervisorContacts.id))

  return found.map(({ group }) => group)
}

// How this person sets up their account (accountDetailsFor).
export async function contactSetUpOf(
  database: Reader,
  personId: string
): Promise<ContactSetUp> {
  const groups = await groupsOf(database, personId)

  return {
    isContact: groups.length > 0,
    isDepartmentContact: groups.some(({ kind }) => kind === "department"),
  }
}
