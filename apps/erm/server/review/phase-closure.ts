import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const signature = z
  .object({
    pmSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

const kept = z
  .object({
    projectManager: z.string().optional().catch(undefined),
    projectName: z.string().optional().catch(undefined),
  })
  .catch({})

async function metadataOf(database: Reader, projectId: string) {
  const [[project], projectManager] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    holderOf(database, projectId, "PM"),
  ])

  return {
    projectManager: projectManager ?? "",
    projectName: project?.name ?? "",
  }
}

// What D6.11's 1.0 and 4.0 show that the system fills: the PM and the
// project's name, read live until the PM submits and kept from then on, and
// the day the PM signed, as both the closure date and 4.0's date.
export async function phaseClosureValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const stored = Object.fromEntries(
    Object.entries(kept.parse(payload)).filter(([, value]) => value)
  )

  const signedOn = signature.parse(payload).pmSignature?.signedAt?.slice(0, 10)

  return {
    ...(await metadataOf(database, projectId)),
    ...stored,
    ...(signedOn && { closureDate: signedOn, signedDate: signedOn }),
  }
}

// Kept with the submitted copy, so a locked D6.11 keeps the PM who closed
// the phase and the project's name then.
export async function phaseClosureOnSubmit(
  database: Reader,
  projectId: string
): Promise<{ values: JsonObject; errors: [] }> {
  return { values: await metadataOf(database, projectId), errors: [] }
}
