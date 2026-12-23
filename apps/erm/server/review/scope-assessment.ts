import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords, type JsonObject } from "@/db/schema"
import { columnSum } from "@imhogen/engine/fields/computed-columns"
import { REVISION_LOG } from "@/lib/revision-log"
import { REJECTED } from "@/lib/scope-assessment"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const text = z.string().trim().min(1)

const rowsOf = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const signature = z
  .object({
    leSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

// Where D6.6 starts before the PM saves anything: one row per change of the
// round's locked D6.5 that is not Rejected, in its order, with the change
// filled in.
export async function scopeAssessmentStart(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<JsonObject> {
  const [log] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, REVISION_LOG),
        eq(toolRecords.cycle, cycle),
        eq(toolRecords.state, "locked")
      )
    )

  return {
    changes: rowsOf.parse(log?.payload.revisions ?? []).flatMap((row) => {
      const change = text.safeParse(row.change)

      return change.success && row.status !== REJECTED
        ? [{ change: change.data }]
        : []
    }),
  }
}

// What 1.0 and 4.0 show that the system fills, read live: the PM, the
// project, the hours and the cost impact the changes add up to, and the day
// the LE signed.
export async function scopeAssessmentValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [[project], assessingPm] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    holderOf(database, projectId, "PM"),
  ])

  const signedAt = signature.parse(payload).leSignature?.signedAt

  return {
    assessingPm,
    projectName: project?.name ?? null,
    totalEffort: columnSum(payload.changes, "effort"),
    totalCostImpact: columnSum(payload.changes, "costImpact"),
    ...(signedAt && { signedDate: signedAt.slice(0, 10) }),
  }
}
