import { asc, eq } from "drizzle-orm"

import { getApp } from "../app/app-definition"
import type { Transaction } from "../db"
import { people, personProjectRoles } from "../db/schema"
import type { AppRole } from "../register"

import { mayComment, whyNoComment } from "./may-comment"

export type Mentionable = { id: string; name: string; roles: AppRole[] }

// Who can be mentioned in a comment on the tool: everyone on the project who may
// write one there, by name, with their roles in the app's order. Whoever may not
// answer is never mentioned. Nobody in an app without mentions.
export async function mentionable(
  database: Pick<Transaction, "select">,
  record: { projectId: string; toolId: string }
): Promise<Mentionable[]> {
  const app = getApp()

  if (!app.rowComments) {
    return []
  }

  const held = await database
    .select({
      id: people.id,
      name: people.name,
      role: personProjectRoles.role,
    })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(eq(personProjectRoles.projectId, record.projectId))
    .orderBy(asc(people.name), asc(people.id))

  const found = new Map<string, Mentionable>()

  for (const { id, name } of held) {
    const roles = app.roles.filter((role) =>
      held.some((each) => each.id === id && each.role === role)
    )

    if (
      !found.has(id) &&
      mayComment(roles, record.toolId) &&
      (await whyNoComment(database, id, record)) === undefined
    ) {
      found.set(id, { id, name, roles })
    }
  }

  return [...found.values()]
}
