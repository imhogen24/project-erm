import { eq } from "drizzle-orm"
import { z } from "zod"

import { people, projects, toolRecords, type JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { clientAndValue } from "@/server/handoff/handoff"
import type { ShownRecord } from "@/server/records/system-values"

type Reader = Pick<Transaction, "select">

const signature = z
  .object({
    leSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

// What D7.1's 1.0 and 4.0 show that the system fills: the AE who submitted
// it, or the one writing it until then; the day the record was started; the
// project and client; and the day the LE signed.
export async function billOfMaterialsValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  writer: string | undefined,
  today = new Date()
): Promise<JsonObject> {
  const started = record && record.state !== "notStarted" ? record.id : null

  const [[project], client, [saved]] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    clientAndValue(database, projectId),
    started
      ? database
          .select({ createdAt: toolRecords.createdAt, submitter: people.name })
          .from(toolRecords)
          .leftJoin(people, eq(people.id, toolRecords.submittedBy))
          .where(eq(toolRecords.id, started))
      : [],
  ])

  const signedAt = signature.parse(record?.payload ?? {}).leSignature?.signedAt

  return {
    extractedBy: saved?.submitter ?? writer ?? null,
    extractionDate: (saved?.createdAt ?? today).toISOString().slice(0, 10),
    projectClient: [project?.name, client?.clientName]
      .filter(Boolean)
      .join(" / "),
    ...(signedAt && { signedDate: signedAt.slice(0, 10) }),
  }
}
