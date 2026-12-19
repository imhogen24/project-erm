import { and, eq, inArray } from "drizzle-orm"

import type { Database } from "@/db"
import { people, personProjectRoles, projects, toolRecords } from "@/db/schema"
import { tools } from "@/server/tools/registry"

import { approvingTurn, nextTurn, turnsOpen, unsignedRows } from "./signatures"

// The tools signed in turn whose next signature is this person's to give,
// and those with a row of theirs to sign, by project, for their dashboard:
// the client signing T3.D2.2a, or a technician their row of D8.3, for
// example. A project that is not active waits for nobody. Whoever submitted
// a record is never waited on for its approving signature.
export async function signaturesWaitingFor(
  database: Database,
  personId: string
): Promise<Map<string, string[]>> {
  const waiting = await rowsWaitingFor(database, personId)

  const signedInTurn = tools
    .listTools()
    .filter((tool) => tool.signInTurn)
    .map((tool) => tool.id)

  if (signedInTurn.length === 0) {
    return waiting
  }

  const rows = await database
    .select({
      projectId: toolRecords.projectId,
      toolId: toolRecords.toolId,
      payload: toolRecords.payload,
      state: toolRecords.state,
      submittedBy: toolRecords.submittedBy,
      role: personProjectRoles.role,
    })
    .from(toolRecords)
    .innerJoin(
      personProjectRoles,
      eq(personProjectRoles.projectId, toolRecords.projectId)
    )
    .innerJoin(projects, eq(projects.id, toolRecords.projectId))
    .where(
      and(
        eq(personProjectRoles.personId, personId),
        eq(projects.status, "active"),
        inArray(toolRecords.toolId, signedInTurn),
        inArray(toolRecords.state, ["draft", "submitted", "approved"])
      )
    )

  for (const row of rows) {
    const next = nextTurn(row.toolId, row.payload)

    const mine =
      next !== undefined &&
      turnsOpen(row.toolId, row.state, row.payload) &&
      (next.signedBy ?? []).includes(row.role) &&
      !(next.key === approvingTurn(row.toolId) && row.submittedBy === personId)

    const listed = waiting.get(row.projectId) ?? []

    if (mine && !listed.includes(row.toolId)) {
      waiting.set(row.projectId, [...listed, row.toolId])
    }
  }

  return waiting
}

// The submitted records of tools locked by their rows' signatures that hold
// a row this person has still to sign, picked by name, such as a
// technician's row of D8.3, by project. A project that is not active waits
// for nobody.
async function rowsWaitingFor(
  database: Database,
  personId: string
): Promise<Map<string, string[]>> {
  const rowSigned = tools
    .listTools()
    .filter((tool) => tool.locksWhenRowsSigned)
    .map((tool) => tool.id)

  const waiting = new Map<string, string[]>()

  if (rowSigned.length === 0) {
    return waiting
  }

  const [person] = await database
    .select({ name: people.name })
    .from(people)
    .where(eq(people.id, personId))

  if (!person) {
    return waiting
  }

  const records = await database
    .selectDistinct({
      id: toolRecords.id,
      projectId: toolRecords.projectId,
      toolId: toolRecords.toolId,
      payload: toolRecords.payload,
    })
    .from(toolRecords)
    .innerJoin(
      personProjectRoles,
      eq(personProjectRoles.projectId, toolRecords.projectId)
    )
    .innerJoin(projects, eq(projects.id, toolRecords.projectId))
    .where(
      and(
        eq(personProjectRoles.personId, personId),
        eq(projects.status, "active"),
        inArray(toolRecords.toolId, rowSigned),
        eq(toolRecords.state, "submitted")
      )
    )

  for (const record of records) {
    const mine = unsignedRows(record.toolId, record.payload).some(
      (row) => row.signer === person.name
    )

    const listed = waiting.get(record.projectId) ?? []

    if (mine && !listed.includes(record.toolId)) {
      waiting.set(record.projectId, [...listed, record.toolId])
    }
  }

  return waiting
}
