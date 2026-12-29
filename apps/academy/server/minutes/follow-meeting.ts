import { isDeepStrictEqual } from "node:util"

import {
  payloadChanges,
  writeAudit,
  type Transaction,
} from "@imhogen/engine/audit"
import { eq } from "drizzle-orm"

import {
  meetingMinutes,
  minutesAttendees,
  type Meeting,
  type MeetingMinutes,
} from "@/db/schema"
import { formOf } from "@/lib/minutes/forms"

import type { InMinutes } from "./access"
import { attendeeRow } from "./create-minutes"
import { minutesPeople } from "./minutes-people"
import { auditedValues, valuesOf, withRows } from "./minutes-values"

// The draft minutes of a confirmed meeting, held until the transaction ends. Nothing once
// they are final or were deleted. The meeting is held first.
export async function holdDraftOf(
  transaction: Transaction,
  meetingId: string
): Promise<MeetingMinutes | undefined> {
  const [minutes] = await transaction
    .select()
    .from(meetingMinutes)
    .where(eq(meetingMinutes.meetingId, meetingId))
    .for("update")

  return minutes?.state === "draft" ? minutes : undefined
}

const followed = [
  "title",
  "date",
  "startsAt",
  "endsAt",
  "timeZone",
] as const satisfies readonly (keyof Meeting & keyof MeetingMinutes)[]

type Followed = Pick<Meeting, (typeof followed)[number]>

// Brings the draft in line with its meeting, which was just changed. What somebody typed
// over stays, and so does the row of somebody taken off who has an attendance or notes.
export async function followMeeting(
  { transaction, actor, project }: InMinutes,
  {
    meetingId,
    before,
    after,
    addedIds,
    removedIds,
    now,
  }: {
    meetingId: string
    before: Followed
    after: Followed
    addedIds: readonly string[]
    removedIds: readonly string[]
    now: Date
  }
): Promise<void> {
  const minutes = await holdDraftOf(transaction, meetingId)

  if (!minutes) {
    return
  }

  const stored = await withRows(transaction, minutes)
  const { everyone, supervisor } = await minutesPeople(transaction, project.id)

  const isStillThere = (personId: string | null) =>
    stored.attendees.some((attendee) => attendee.personId === personId)

  const kept = stored.attendees.filter(
    ({ personId, attendance, notes }) =>
      personId === null ||
      !removedIds.includes(personId) ||
      attendance !== null ||
      notes.trim() !== ""
  )

  const added = everyone
    .filter(({ id }) => addedIds.includes(id) && !isStillThere(id))
    .map((person) => ({
      ...attendeeRow(person, supervisor?.id),
      attendance: null,
    }))

  const next = {
    minutes: {
      ...minutes,
      ...Object.fromEntries(
        followed.flatMap((key) =>
          minutes[key] === before[key] ? [[key, after[key]]] : []
        )
      ),
    },
    attendees: [...kept, ...added].map((attendee, place) => ({
      ...attendee,
      minutesId: minutes.id,
      place,
    })),
    items: stored.items,
  }

  if (isDeepStrictEqual(valuesOf(stored), valuesOf(next))) {
    return
  }

  const form = formOf(minutes.form)

  const changes = payloadChanges(
    auditedValues(form, stored),
    auditedValues(form, next)
  )

  await transaction
    .update(meetingMinutes)
    .set({
      title: next.minutes.title,
      date: next.minutes.date,
      startsAt: next.minutes.startsAt,
      endsAt: next.minutes.endsAt,
      timeZone: next.minutes.timeZone,
      // Always later than the last save, so whoever has them open is told to reload.
      savedAt: new Date(Math.max(now.getTime(), minutes.savedAt.getTime() + 1)),
    })
    .where(eq(meetingMinutes.id, minutes.id))
  await transaction
    .delete(minutesAttendees)
    .where(eq(minutesAttendees.minutesId, minutes.id))

  if (next.attendees.length > 0) {
    await transaction.insert(minutesAttendees).values(next.attendees)
  }

  await writeAudit(
    transaction,
    { recordId: null, projectId: project.id, actor, action: "updated" },
    changes.map((change) => ({
      ...change,
      field: change.field.replace(/^payload/, `minutes.${minutes.id}`),
    }))
  )
}
