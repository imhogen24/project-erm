import { and, desc, eq } from "drizzle-orm"

import type { Transaction } from "../db"
import {
  people,
  personProjectRoles,
  toolRecords,
  type JsonObject,
} from "../db/schema"
import type { AppRole } from "../register"

type Reader = Pick<Transaction, "select">

// The payload of the project's latest locked record of the tool, or empty.
export async function lockedPayload(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<JsonObject> {
  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        eq(toolRecords.state, "locked")
      )
    )
    .orderBy(desc(toolRecords.cycle))
    .limit(1)

  return record?.payload ?? {}
}

// The name of the person holding the role on the project, or empty.
export async function holderOf(
  database: Reader,
  projectId: string,
  role: AppRole
) {
  const [person] = await database
    .select({ name: people.name })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        eq(personProjectRoles.projectId, projectId),
        eq(personProjectRoles.role, role)
      )
    )
    .limit(1)

  return person?.name ?? ""
}
