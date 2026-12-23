import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import { COMPLETION_NOTICE } from "@/lib/completion-notice"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf, lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const text = z.string().catch("")

const signature = z
  .object({ qaSignature: z.object({ signedAt: z.string() }).optional() })
  .catch({})

// Where D9.1 starts: `writer`, the QA Officer opening it, as the Assigned
// QA Officer, today as the Date of Prep, the unit where D8.6 left it, and
// the project's Lead Engineer.
export async function qaChecklistStart(
  database: Reader,
  projectId: string,
  writer: string,
  today = new Date()
): Promise<JsonObject> {
  const [notice, lead] = await Promise.all([
    lockedPayload(database, projectId, COMPLETION_NOTICE),
    holderOf(database, projectId, "LE"),
  ])

  return {
    qaOfficer: writer,
    prepDate: today.toISOString().slice(0, 10),
    unitLocation: text.parse(notice.machineLocation),
    leadEngineer: lead,
  }
}

// What D9.1 shows that the system fills: the project's name, and the day
// the QA Officer signed.
export async function qaChecklistValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))

  const signedOn = signature.parse(payload).qaSignature?.signedAt.slice(0, 10)

  const values: JsonObject = { projectName: project?.name ?? null }

  if (signedOn) {
    values.signedDate = signedOn
  }

  return values
}
