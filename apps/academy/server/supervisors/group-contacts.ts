import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, isNull, sql } from "drizzle-orm"

import { people, supervisorContacts } from "@/db/schema"
import { inboxOf } from "@/lib/email-address"

import { isOnTeam, type TeamMember } from "./team"

export type GroupContact = {
  id: string
  name: string
  email: string
  // Empty until they have an account whose email is confirmed. They are a
  // contact all the same, because they get the emails.
  personId: string | null
}

// The contacts of a group who have not been removed. Owning the inbox is the
// proof, so an account with an unconfirmed email is never a contact's.
export async function contactsOf(
  database: Reader,
  groupId: string
): Promise<GroupContact[]> {
  return database
    .select({
      id: supervisorContacts.id,
      name: supervisorContacts.name,
      email: supervisorContacts.email,
      personId: people.id,
    })
    .from(supervisorContacts)
    .leftJoin(
      people,
      and(
        sql`lower(${people.email}) = ${supervisorContacts.email}`,
        eq(people.emailVerified, true)
      )
    )
    .where(
      and(
        eq(supervisorContacts.groupId, groupId),
        isNull(supervisorContacts.removedAt)
      )
    )
    .orderBy(asc(supervisorContacts.addedAt), asc(supervisorContacts.id))
}

// Those who may decide for a team: not one on the team, and not the supervisor.
export function contactsWhoMayDecide(
  contacts: readonly GroupContact[],
  team: readonly TeamMember[],
  supervisorEmail: string
): GroupContact[] {
  return contacts.filter(
    (contact) =>
      !isOnTeam(team, contact) &&
      inboxOf(contact.email) !== inboxOf(supervisorEmail)
  )
}
