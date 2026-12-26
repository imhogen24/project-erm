import { and, desc, eq, ne } from "drizzle-orm"

import { getApp } from "../app/app-definition"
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

// Which records of another tool a pick list reads: the locked ones, or in an app
// whose screens are drafts together (`picksFromDrafts`), any that is not void.
export const isPickable = () =>
  getApp().picksFromDrafts
    ? ne(toolRecords.state, "void")
    : eq(toolRecords.state, "locked")

// The payload a pick list reads its rows from: the latest such record's, or
// empty.
export async function pickedFrom(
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
        isPickable()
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
