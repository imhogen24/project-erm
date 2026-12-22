import { and, asc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import {
  intakeSubmissions,
  people,
  personProjectRoles,
  type Role,
} from "@/db/schema"

// Who a meeting invite goes to, read without the records module, so a
// tool's submit check can use it.

type Reader = Pick<Database, "select">

export type TeamMember = {
  personId: string
  name: string
  email: string
  roles: Role[]
}

// IMHOGEN's people on the project, each once with every role they hold
// there: who the OM chooses attendees from. The client is not one of them.
export async function projectTeam(
  database: Reader,
  projectId: string
): Promise<TeamMember[]> {
  const rows = await database
    .select({
      personId: people.id,
      name: people.name,
      email: people.email,
      role: personProjectRoles.role,
    })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        eq(personProjectRoles.projectId, projectId),
        ne(personProjectRoles.role, "Client")
      )
    )
    .orderBy(asc(people.name))

  const team = new Map<string, TeamMember>()

  for (const row of rows) {
    const member = team.get(row.personId) ?? {
      personId: row.personId,
      name: row.name,
      email: row.email,
      roles: [],
    }

    member.roles.push(row.role)
    team.set(row.personId, member)
  }

  return [...team.values()]
}

export const request = z.object({
  contact_person: z.string().optional(),
  email: z.string().optional(),
  project_title: z.string().optional(),
})

export type ClientAttendee = { name: string; email: string }

// Who attends from the client: the contact on the web request, then any other
// client account on the project.
export async function clientAttendees(
  database: Reader,
  projectId: string
): Promise<ClientAttendee[]> {
  const [submission] = await database
    .select({ submission: intakeSubmissions.submission })
    .from(intakeSubmissions)
    .where(eq(intakeSubmissions.projectId, projectId))
    .limit(1)

  const answers = request.safeParse(submission?.submission ?? {}).data ?? {}
  const email = z.email().safeParse(answers.email?.trim())

  const accounts = await database
    .select({ name: people.name, email: people.email })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        eq(personProjectRoles.projectId, projectId),
        eq(personProjectRoles.role, "Client")
      )
    )
    .orderBy(asc(people.name))

  const attendees: ClientAttendee[] = email.success
    ? [
        {
          name: answers.contact_person?.trim() || email.data,
          email: email.data,
        },
      ]
    : []

  for (const account of accounts) {
    if (
      !attendees.some(
        (each) => each.email.toLowerCase() === account.email.toLowerCase()
      )
    ) {
      attendees.push(account)
    }
  }

  return attendees
}
