import { and, eq, inArray } from "drizzle-orm"

import { meetingPeople, type Meeting } from "@/db/schema"
import { emailsAfter } from "@/lib/meetings/after-change"
import { meetingPath } from "@/lib/project-paths"
import type { QueuedEmail } from "@/server/email/queued-email"
import type { InMinutes } from "@/server/minutes/access"
import { followMeeting } from "@/server/minutes/follow-meeting"
import { minutesPeople } from "@/server/minutes/minutes-people"
import { tellPeople } from "@/server/projects/tell-people"

import { cancellationTo, requestTo, withAddresses } from "./meeting-emails"
import { noteSequence } from "./meeting-people"

// What follows from a change to a confirmed meeting, in its transaction: who is invited,
// the draft minutes and the bell. Gives the emails to send once it is saved.
export async function followChange(
  inside: InMinutes,
  {
    before,
    after,
    were,
    are,
    now,
  }: {
    before: Meeting
    after: Meeting
    // The IDs of everyone invited before the change and after it.
    were: readonly string[]
    are: readonly string[]
    now: Date
  }
): Promise<QueuedEmail[]> {
  const { transaction, actor, project } = inside
  const { id: meetingId, sequence } = after
  const projectId = project.id

  const { updated, invited, takenOff } = emailsAfter({
    before,
    after,
    were,
    are,
  })

  if (takenOff.length > 0) {
    await transaction
      .delete(meetingPeople)
      .where(
        and(
          eq(meetingPeople.meetingId, meetingId),
          inArray(meetingPeople.personId, takenOff)
        )
      )
  }

  if (invited.length > 0) {
    await transaction.insert(meetingPeople).values(
      invited.map((personId) => ({
        meetingId,
        personId,
        lastSequence: sequence,
        invitedSequence: sequence,
      }))
    )
  }

  await noteSequence(transaction, meetingId, updated, {
    lastSequence: sequence,
  })
  await followMeeting(inside, {
    meetingId,
    before,
    after,
    addedIds: invited,
    removedIds: takenOff,
    now,
  })

  const { everyone } = await minutesPeople(transaction, projectId)
  const isHere = (id: string) => everyone.some((person) => person.id === id)
  const path = meetingPath(projectId, meetingId)

  // Whoever is taken off reads the title they know.
  for (const [ids, title] of [
    [updated, `Meeting changed: ${after.title}`],
    [invited, `Meeting confirmed: ${after.title}`],
    [takenOff.filter(isHere), `You are no longer invited: ${before.title}`],
  ] as const) {
    await tellPeople(
      { transaction, actor, projectId },
      { to: ids.map((id) => ({ id })), kind: "meeting", title, path }
    )
  }

  const request = {
    projectId,
    meeting: after,
    project: project.name,
    people: everyone.flatMap(({ id, name }) => (are.includes(id) ? name : [])),
    now,
  }

  // As it stands in their calendar, with nothing of what was changed at the same time.
  const cancellation = { projectId, meeting: { ...before, sequence }, now }

  return [
    ...(await withAddresses(transaction, updated)).map((person) =>
      requestTo(request, person, true)
    ),
    ...(await withAddresses(transaction, invited)).map((person) =>
      requestTo(request, person, false)
    ),
    ...(await withAddresses(transaction, takenOff)).map((person) =>
      cancellationTo(cancellation, person, isHere(person.id))
    ),
  ]
}
