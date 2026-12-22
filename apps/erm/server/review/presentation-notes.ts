import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { toolRecords, type JsonObject } from "@/db/schema"
import { PRESENTATION_INVITE } from "@/lib/presentation-invite"
import type { Transaction } from "@imhogen/engine/audit"

type Reader = Pick<Transaction, "select">

const invite = z
  .object({
    proposedDate: z.string().optional().catch(undefined),
    leadPresenter: z.string().optional().catch(undefined),
    clientAttendees: z.string().optional().catch(undefined),
  })
  .catch({})

const signature = z
  .object({
    pmSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

// Where D6.3 starts before the PM saves anything: the meeting the same
// round's locked D6.2 set, its date, lead presenter and client attendees.
// The PM can change each.
export async function presentationNotesStart(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<JsonObject> {
  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, PRESENTATION_INVITE),
        eq(toolRecords.cycle, cycle),
        eq(toolRecords.state, "locked")
      )
    )
    .limit(1)

  const meeting = invite.parse(record?.payload ?? {})

  return {
    ...(meeting.proposedDate && { actualDate: meeting.proposedDate }),
    ...(meeting.leadPresenter && { leadPresenter: meeting.leadPresenter }),
    ...(meeting.clientAttendees && {
      clientAttendees: meeting.clientAttendees,
    }),
  }
}

// What D6.3 shows that the system fills: the day the PM signed.
export function presentationNotesValues(payload: JsonObject): JsonObject {
  const signedAt = signature.parse(payload).pmSignature?.signedAt

  return signedAt ? { signedDate: signedAt.slice(0, 10) } : {}
}
