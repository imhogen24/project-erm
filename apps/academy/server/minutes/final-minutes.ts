import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Reader } from "@imhogen/engine/permissions"
import { asc, eq } from "drizzle-orm"

import { minutesCorrections, type MeetingMinutes } from "@/db/schema"
import { dayIn, zoneOr } from "@/lib/minutes/meeting-time"
import type { FinalMinutes, SignedOff } from "@/lib/minutes/shown"
import { needsApproval } from "@/lib/minutes/steps"

import type { MinutesPerson } from "./minutes-people"

// Who stands behind final minutes. `supervisor` is the confirmed one now, who is the one
// that can still approve.
function supervisorRow(
  minutes: MeetingMinutes,
  supervisor: Pick<MinutesPerson, "name"> | undefined,
  day: (at: Date) => string
): SignedOff {
  const role = "Supervisor"
  const { approvedAt, supervisorName } = minutes

  if (approvedAt) {
    return {
      role,
      person: supervisorName ?? "-",
      decision: "Approved",
      date: day(approvedAt),
    }
  }

  return needsApproval(minutes.form)
    ? {
        role,
        person: supervisor?.name ?? "-",
        decision: "Pending",
        date: null,
      }
    : {
        role,
        person: supervisorName ?? "-",
        decision: "Not required",
        date: null,
      }
}

// What stands under final minutes: who signed them off, and what was corrected since.
// The days are those where the meeting was.
export async function finalOf(
  database: Reader,
  minutes: MeetingMinutes,
  supervisor: Pick<MinutesPerson, "name"> | undefined
): Promise<FinalMinutes> {
  const day = (at: Date) => dayIn(at, zoneOr(minutes.timeZone ?? undefined))
  const { personNames, noteTakerId, savedAt, approvedAt } = minutes
  // The database has both of every set of final minutes.
  const finalizedAt = minutes.finalizedAt!
  const finalizedBy = minutes.finalizedBy!

  const corrections = await database
    .select()
    .from(minutesCorrections)
    .where(eq(minutesCorrections.minutesId, minutes.id))
    .orderBy(asc(minutesCorrections.writtenAt), asc(minutesCorrections.id))

  return {
    signedOff: [
      {
        role: "Note taker",
        person: (noteTakerId && personNames[noteTakerId]) || "-",
        decision: "Written",
        date: day(savedAt),
      },
      {
        role: "Finalized by",
        person: personNames[finalizedBy] ?? "-",
        decision: "Finalized",
        date: day(finalizedAt),
      },
      supervisorRow(minutes, supervisor, day),
    ],
    corrections: corrections.map(({ id, text, writtenByName, writtenAt }) => ({
      id,
      text,
      person: writtenByName,
      date: day(writtenAt),
    })),
    stateLine: approvedAt
      ? `Approved ${shownDay(day(approvedAt))}`
      : `Finalized ${shownDay(day(finalizedAt))}`,
  }
}
