import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, isNull } from "drizzle-orm"

import { people, supervisorListPeople } from "@/db/schema"
import type { ImhogenReason, TeamKind } from "@/db/supervisor-lists"
import { inboxOf } from "@/lib/email-address"

import { contactsOf, contactsWhoMayDecide } from "./group-contacts"
import { isOnTeam, type TeamMember } from "./team"

type Asked = {
  groupId: string | null
  supervisorEmail: string
  team: readonly TeamMember[]
}

// Whether the group's list confirms this supervisor for this team. An entry
// made by someone on the team, or by the supervisor, does not count: nobody may
// choose who approves their own work.
export async function isConfirmedByList(
  database: Reader,
  { groupId, supervisorEmail, team }: Asked
): Promise<boolean> {
  if (!groupId) {
    return false
  }

  const [entry] = await database
    .select({ personId: people.id, email: people.email })
    .from(supervisorListPeople)
    .innerJoin(people, eq(people.id, supervisorListPeople.addedBy))
    .where(
      and(
        eq(supervisorListPeople.groupId, groupId),
        eq(supervisorListPeople.email, supervisorEmail),
        isNull(supervisorListPeople.removedAt)
      )
    )

  return (
    entry !== undefined &&
    !isOnTeam(team, entry) &&
    inboxOf(entry.email) !== inboxOf(supervisorEmail)
  )
}

// Why a request goes to IMHOGEN. Nothing when it waits for a contact.
export async function whyImhogen(
  database: Reader,
  { groupId, supervisorEmail, team, teamKind }: Asked & { teamKind: TeamKind }
): Promise<ImhogenReason | undefined> {
  if (teamKind === "independent") {
    return "independent_team"
  }

  const contacts = groupId ? await contactsOf(database, groupId) : []

  if (contacts.length === 0) {
    return "no_contact"
  }

  return contactsWhoMayDecide(contacts, team, supervisorEmail).length === 0
    ? "contact_on_team"
    : undefined
}
