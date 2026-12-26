import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { people } from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import { isStaff } from "@/server/staff/is-staff"

import { contactsOf } from "./group-contacts"
import { isOnTeam, teamOf } from "./team"

export type Decider = "contact" | "imhogen"

// What somebody is to a team when its supervisor is decided. Whoever is on the
// team, or is the supervisor, by account or by inbox, may not decide: each
// caller refuses them in its own words.
export type Standing = {
  // Someone who is both decides as IMHOGEN. Nothing for anyone else.
  as?: Decider
  isOnTeam: boolean
  isSupervisor: boolean
}

export async function standingOf(
  database: Reader,
  actor: string,
  {
    projectId,
    groupId,
    supervisorEmail,
  }: { projectId: string; groupId: string | null; supervisorEmail?: string }
): Promise<Standing> {
  const [person] = await database
    .select({ personId: people.id, email: people.email })
    .from(people)
    .where(eq(people.id, actor))

  if (!person) {
    return { isOnTeam: false, isSupervisor: false }
  }

  const contacts = groupId ? await contactsOf(database, groupId) : []
  const isContact = contacts.some(({ personId }) => personId === actor)

  return {
    as: (await isStaff(database, actor))
      ? "imhogen"
      : isContact
        ? "contact"
        : undefined,
    isOnTeam: isOnTeam(await teamOf(database, projectId), person),
    isSupervisor:
      supervisorEmail !== undefined &&
      inboxOf(person.email) === inboxOf(supervisorEmail),
  }
}
