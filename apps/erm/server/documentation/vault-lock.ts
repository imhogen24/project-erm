import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import { writeAudit, type Transaction } from "@imhogen/engine/audit"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

// What D10.4 shows that the system fills: the project's name, and the day
// the Head of Engineering signed.
export async function vaultValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))

  const signedOn = signedAt.parse(payload.heSignature)?.signedAt.slice(0, 10)

  return {
    projectName: project?.name ?? "",
    ...(signedOn && { signedDate: signedOn }),
  }
}

// D10.4 locked: the project's CAD archive is locked as of `now`, which the
// archive screen shows.
export async function lockArchive(
  transaction: Transaction,
  actor: string,
  projectId: string,
  now: Date
): Promise<void> {
  await transaction
    .update(projects)
    .set({ archiveLockedAt: now })
    .where(eq(projects.id, projectId))

  await writeAudit(
    transaction,
    {
      recordId: null,
      projectId,
      actor,
      action: "updated",
      reason: "D10.4 locked the project's archive",
    },
    [{ field: "archiveLockedAt", oldValue: null, newValue: now.toISOString() }]
  )
}
