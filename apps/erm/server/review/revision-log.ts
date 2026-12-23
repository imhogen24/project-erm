import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords, type JsonObject } from "@/db/schema"
import { CLIENT_FEEDBACK } from "@/lib/client-feedback"
import { PRESENTATION_NOTES } from "@/lib/presentation-notes"
import { FROM_FORM, FROM_MEETING, PENDING } from "@/lib/revision-log"
import { rowCount, rowsWith } from "@/lib/table-counts"
import type { Transaction } from "@imhogen/engine/audit"
import { clientAndValue } from "@/server/handoff/handoff"
import { holderOf } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const text = z.string().trim().min(1)

const rowsOf = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const signature = z
  .object({
    pmSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

// `column` of each row of the locked record's `field`, as starting rows
// from `source`, each Pending.
function rowsFrom(
  payload: JsonObject | undefined,
  field: string,
  column: string,
  source: string
): JsonObject[] {
  return rowsOf.parse(payload?.[field] ?? []).flatMap((row) => {
    const change = text.safeParse(row[column])

    return change.success
      ? [{ source, change: change.data, status: PENDING }]
      : []
  })
}

// Where D6.5 starts before the PM saves anything: one row per comment of
// the round's locked D6.3, then one per request of its locked D6.4.
export async function revisionLogStart(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<JsonObject> {
  const locked = await database
    .select({ toolId: toolRecords.toolId, payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.toolId, [PRESENTATION_NOTES, CLIENT_FEEDBACK]),
        eq(toolRecords.cycle, cycle),
        eq(toolRecords.state, "locked")
      )
    )

  const payloadOf = (toolId: string) =>
    locked.find((record) => record.toolId === toolId)?.payload

  return {
    revisions: [
      ...rowsFrom(
        payloadOf(PRESENTATION_NOTES),
        "comments",
        "comment",
        FROM_MEETING
      ),
      ...rowsFrom(payloadOf(CLIENT_FEEDBACK), "requests", "change", FROM_FORM),
    ],
  }
}

// What 1.0 and 3.0 show that the system fills, read live: the PM, the
// project and client, how many revisions the log holds and how many are
// still Pending, counting the starting rows before the first save, and the
// day the PM signed.
export async function revisionLogValues(
  database: Reader,
  projectId: string,
  payload: JsonObject,
  cycle = 1
): Promise<JsonObject> {
  const [[project], client, projectManager] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    clientAndValue(database, projectId),
    holderOf(database, projectId, "PM"),
  ])

  const signedAt = signature.parse(payload).pmSignature?.signedAt

  const revisions =
    payload.revisions ??
    (await revisionLogStart(database, projectId, cycle)).revisions

  return {
    projectManager,
    projectClient: [project?.name, client?.clientName]
      .filter(Boolean)
      .join(" / "),
    totalRevisions: rowCount(revisions),
    openRevisions: rowsWith(revisions, "status", PENDING),
    ...(signedAt && { signedDate: signedAt.slice(0, 10) }),
  }
}
