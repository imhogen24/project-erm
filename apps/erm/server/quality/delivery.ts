import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const day = z.iso.date().optional().catch(undefined)

// Where D9.8 starts: `writer`, the QA Officer opening it, as the Issuing QA
// Officer, today as the Notice Date, and the project's PM as the Receiving
// PM.
export async function deliveryStart(
  database: Reader,
  projectId: string,
  writer: string,
  today = new Date()
): Promise<JsonObject> {
  const pm = await holderOf(database, projectId, "PM")

  return {
    issuedBy: writer,
    noticeDate: today.toISOString().slice(0, 10),
    ...(pm && { receivingPm: pm }),
  }
}

// What D9.8 shows that the system fills: the project's name, and the day
// the PM signed.
export async function deliveryValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))

  const signedOn = signedAt.parse(payload.pmSignature)?.signedAt.slice(0, 10)

  return {
    projectName: project?.name ?? "",
    ...(signedOn && { signedDate: signedOn }),
  }
}

// A delivery can't be set for a day already gone.
export function deliveryProblems(payload: JsonObject, today = new Date()) {
  const target = day.parse(payload.targetDate)

  return target && target < today.toISOString().slice(0, 10)
    ? [
        {
          field: "targetDate",
          message: "The delivery date can't be in the past",
        },
      ]
    : []
}
