import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords, type JsonObject } from "@/db/schema"
import { columnSum } from "@imhogen/engine/fields/computed-columns"
import { PENDING } from "@/lib/revision-tickets"
import { SCOPE_ASSESSMENT, executeDirectives } from "@/lib/scope-assessment"
import type { Transaction } from "@imhogen/engine/audit"
import { clientAndValue } from "@/server/handoff/handoff"
import { holderOf } from "@imhogen/engine/records/project-reads"
import type { ShownRecord } from "@/server/records/system-values"

type Reader = Pick<Transaction, "select">

const text = z.string().trim().min(1)

const hours = z.number().finite()

const rowsOf = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const signature = z
  .object({
    pmSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

// Where D6.7 starts before the PM saves anything: one Pending ticket per
// change of the round's locked D6.6 marked Execute Revision or Execute
// Scope Reduction, in its order, with the change and its estimated hours.
export async function revisionTicketsStart(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<JsonObject> {
  const [assessment] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, SCOPE_ASSESSMENT),
        eq(toolRecords.cycle, cycle),
        eq(toolRecords.state, "locked")
      )
    )

  return {
    tickets: rowsOf
      .parse(assessment?.payload.changes ?? [])
      .flatMap((row): JsonObject[] => {
        const change = text.safeParse(row.change)
        const effort = hours.safeParse(row.effort)
        const directive = text.safeParse(row.directive)

        if (
          !change.success ||
          !directive.success ||
          !executeDirectives.includes(directive.data)
        ) {
          return []
        }

        return [
          {
            change: change.data,
            ...(effort.success && { hours: effort.data }),
            status: PENDING,
          },
        ]
      }),
  }
}

// What 1.0 and 3.0 show that the system fills, read live: the PM, the day
// the record was started (today before it is), the project and client, the
// hours the tickets add up to, and the day the PM signed.
export async function revisionTicketsValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  today = new Date()
): Promise<JsonObject> {
  const payload = record?.payload ?? {}

  const [[project], client, issuingPm, [saved]] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    clientAndValue(database, projectId),
    holderOf(database, projectId, "PM"),
    record && record.state !== "notStarted"
      ? database
          .select({ createdAt: toolRecords.createdAt })
          .from(toolRecords)
          .where(eq(toolRecords.id, record.id))
      : [],
  ])

  const signedAt = signature.parse(payload).pmSignature?.signedAt

  return {
    issuingPm,
    dateIssued: (saved?.createdAt ?? today).toISOString().slice(0, 10),
    projectClient: [project?.name, client?.clientName]
      .filter(Boolean)
      .join(" / "),
    totalHours: columnSum(payload.tickets, "hours"),
    ...(signedAt && { signedDate: signedAt.slice(0, 10) }),
  }
}
