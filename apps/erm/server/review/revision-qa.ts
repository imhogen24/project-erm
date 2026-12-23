import { eq } from "drizzle-orm"
import { z } from "zod"

import { people, projects, toolRecords, type JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import type { ShownRecord } from "@/server/records/system-values"

type Reader = Pick<Transaction, "select">

const signature = z
  .object({
    heSignature: z
      .object({ signedBy: z.string(), signedAt: z.string() })
      .optional()
      .catch(undefined),
  })
  .catch({})

// What 1.0 and 3.0 show that the system fills, read live: the reviewing
// officer (the HE who signed, else the project's HE), the day the record
// was started (today before it is), the project, and the day the HE signed.
export async function revisionQaValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  today = new Date()
): Promise<JsonObject> {
  const signed = signature.parse(record?.payload ?? {}).heSignature

  const [[project], signer, holder, [saved]] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    signed
      ? database
          .select({ name: people.name })
          .from(people)
          .where(eq(people.id, signed.signedBy))
      : [],
    holderOf(database, projectId, "HE"),
    record && record.state !== "notStarted"
      ? database
          .select({ createdAt: toolRecords.createdAt })
          .from(toolRecords)
          .where(eq(toolRecords.id, record.id))
      : [],
  ])

  return {
    reviewingOfficer: signer[0]?.name ?? holder,
    reviewDate: (saved?.createdAt ?? today).toISOString().slice(0, 10),
    projectName: project?.name ?? null,
    ...(signed && { signedDate: signed.signedAt.slice(0, 10) }),
  }
}
