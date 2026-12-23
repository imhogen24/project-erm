import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

// Where D10.5 starts: the project's Lead Engineer.
export async function lessonsStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const le = await holderOf(database, projectId, "LE")

  return le ? { leadEngineer: le } : {}
}

// What D10.5 shows that the system fills: the project's name, and the day
// the Head of Engineering signed.
export async function lessonsValues(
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
