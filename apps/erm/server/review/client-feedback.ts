import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords, type JsonObject } from "@/db/schema"
import { PRESENTATION_NOTES } from "@/lib/presentation-notes"
import type { Transaction } from "@imhogen/engine/audit"
import { clientAndValue } from "@/server/handoff/handoff"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { clientAttendees } from "@/server/meetings/attendees"

type Reader = Pick<Transaction, "select">

// 1.0's names and dispatch date as they were when the client submitted.
const kept = z
  .object({
    projectName: z.string().optional().catch(undefined),
    clientOrganization: z.string().optional().catch(undefined),
    projectManager: z.string().optional().catch(undefined),
    dispatchedDate: z.string().optional().catch(undefined),
  })
  .catch({})

const signature = z
  .object({
    clientSignature: z
      .object({ signedAt: z.string() })
      .optional()
      .catch(undefined),
  })
  .catch({})

// Where D6.4 starts before the client saves anything: the project's client
// contact as the signatory, which the client can change.
export async function clientFeedbackStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const contact = (await clientAttendees(database, projectId))[0]?.name

  return contact ? { signatory: contact } : {}
}

// The day the round's D6.3 locked, which is when the form went to the
// client.
async function dispatchedOn(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<string | undefined> {
  const [minutes] = await database
    .select({ lockedAt: toolRecords.lockedAt })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, PRESENTATION_NOTES),
        eq(toolRecords.cycle, cycle),
        eq(toolRecords.state, "locked")
      )
    )
    .limit(1)

  return minutes?.lockedAt?.toISOString().slice(0, 10)
}

// 1.0's names and dispatch date, read now.
async function metadataOf(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<JsonObject> {
  const [[project], client, projectManager, dispatchedDate] = await Promise.all(
    [
      database
        .select({ name: projects.name })
        .from(projects)
        .where(eq(projects.id, projectId)),
      clientAndValue(database, projectId),
      holderOf(database, projectId, "PM"),
      dispatchedOn(database, projectId, cycle),
    ]
  )

  return {
    projectName: project?.name ?? "",
    clientOrganization: client?.clientName ?? "",
    projectManager,
    ...(dispatchedDate && { dispatchedDate }),
  }
}

// What 1.0 and 3.0 show that the system fills: the project, the client,
// the PM and when the form went out, read live until the client submits
// and kept from then on, and when the client signed.
export async function clientFeedbackValues(
  database: Reader,
  projectId: string,
  cycle: number,
  payload: JsonObject
): Promise<JsonObject> {
  const stored = Object.fromEntries(
    Object.entries(kept.parse(payload)).filter(([, value]) => value)
  )

  const signedOn = signature
    .parse(payload)
    .clientSignature?.signedAt.slice(0, 10)

  return {
    ...(await metadataOf(database, projectId, cycle)),
    ...stored,
    ...(signedOn && { returnedDate: signedOn, signedDate: signedOn }),
  }
}

// Kept with the submitted copy, so a locked D6.4 shows the PM and names it
// was signed under.
export async function clientFeedbackOnSubmit(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<{ values: JsonObject; errors: [] }> {
  return { values: await metadataOf(database, projectId, cycle), errors: [] }
}
