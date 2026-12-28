import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm"

import { emailLog, meetingPeople, meetings } from "@/db/schema"
import { peopleProblem } from "@/lib/meetings/fields"
import { hasStarted } from "@/lib/meetings/meeting"
import { minutesRolesOf } from "@/lib/meetings/minutes-roles"
import { meetingPath } from "@/lib/project-paths"
import {
  linkTo,
  sendQueued,
  type QueuedEmail,
} from "@/server/email/queued-email"
import { meetingInvitation } from "@/server/email/templates/meeting-invitation"
import type { SeenMeeting } from "@/lib/meetings/shown"
import { whyNoneNew } from "@/server/minutes/access"
import { startDraft } from "@/server/minutes/create-minutes"
import { emailsOf, isStudentRole } from "@/server/projects/project-people"
import { emailAbout, tellPeople } from "@/server/projects/tell-people"

import { changeMeetings, holdPlanned } from "./access"
import { noNewMinutes, startPassed, wrongPeople } from "./meeting-errors"
import { asInvitable, invitedTo, readInvitable } from "./meeting-people"
import { auditedMeeting, meetingChange } from "./save-meeting"

type Invitation = { personId: string; sequence: number; email: QueuedEmail }

type Confirm = { ctx: ActionContext; input: SeenMeeting; now?: Date }

// Confirms a planned meeting: it is confirmed, its draft minutes start, and the bell and
// the audit log are written, all or nothing. Gives the invitations, which only
// confirmMeeting sends, so the seed can leave them out.
export async function saveConfirmation({
  ctx,
  input: seen,
  now = new Date(),
}: Confirm): Promise<Invitation[]> {
  const { projectId, meetingId } = seen

  return changeMeetings({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project } = inside
    const meeting = await holdPlanned(transaction, seen)

    if (hasStarted(meeting, now)) {
      throw startPassed()
    }

    if (whyNoneNew(inside, meeting.workbook)) {
      throw noNewMinutes()
    }

    const invitedIds = await invitedTo(transaction, meetingId)
    const invitable = await readInvitable(transaction, projectId)

    const problem = peopleProblem(
      { form: meeting.form, people: invitedIds },
      invitable.map(asInvitable)
    )

    if (problem) {
      throw wrongPeople(problem)
    }

    // In the order of the minutes.
    const invited = invitable.filter(({ id }) => invitedIds.includes(id))

    const [first, ...others] = invited
      .filter(({ roles }) => roles.some(isStudentRole))
      .map(({ id }) => id)

    const minutesRoles = minutesRolesOf({
      actor,
      leaderId: invitable.find(({ roles }) => roles.includes("PL"))?.id,
      invited: invited.map(({ id }) => id),
      // peopleProblem let no meeting without a student through.
      students: [first!, ...others],
    })

    const [confirmed] = await transaction
      .update(meetings)
      .set({
        state: "confirmed",
        version: meeting.version + 1,
        confirmedBy: actor,
        confirmedAt: now,
        ...minutesRoles,
      })
      .where(eq(meetings.id, meetingId))
      .returning()

    const { title, sequence } = confirmed!

    await startDraft(inside, {
      input: {
        workbook: meeting.workbook,
        form: meeting.form,
        title,
        date: meeting.date,
        start: meeting.startsAt,
        end: meeting.endsAt,
        zone: meeting.timeZone,
      },
      planned: { meetingId, people: invited, ...minutesRoles },
      now,
    })

    const path = meetingPath(projectId, meetingId)

    await tellPeople(
      { transaction, actor, projectId },
      {
        to: invited,
        kind: "meeting",
        title: `Meeting confirmed: ${title}`,
        path,
      }
    )
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "transitioned" },
      [
        meetingChange(
          meetingId,
          auditedMeeting(meeting, invitedIds),
          auditedMeeting(confirmed!, invitedIds)
        ),
      ]
    )

    const addresses = await emailsOf(transaction, invitedIds)
    const people = invited.map(({ name }) => name)

    return invited.map(({ id, name }) => {
      const person = {
        id,
        name,
        email: addresses.find((each) => each.id === id)!.email,
      }

      return {
        personId: id,
        sequence,
        email: emailAbout(
          projectId,
          person,
          "meeting",
          `${meetingId}-${sequence}`,
          () =>
            meetingInvitation({
              meeting: confirmed!,
              project: project.name,
              to: person,
              people,
              link: linkTo(path),
              now,
            })
        ),
      }
    })
  })
}

// The same, then each person gets their invitation. One that fails never undoes the
// meeting.
export async function confirmMeeting({
  ctx,
  input,
  now,
}: Confirm): Promise<void> {
  const invitations = await saveConfirmation({ ctx, input, now })

  await sendQueued(
    ctx,
    invitations.map(({ email }) => email)
  )
  await noteSent(ctx, input.meetingId, invitations)
}

// Keeps which version of the meeting each person's calendar has: only of the invitations
// that went out.
async function noteSent(
  { database }: Pick<ActionContext, "database">,
  meetingId: string,
  invitations: readonly Invitation[]
): Promise<void> {
  const sent = await database
    .select({ key: emailLog.key })
    .from(emailLog)
    .where(
      and(
        eq(emailLog.status, "sent"),
        inArray(
          emailLog.key,
          invitations.map(({ email }) => email.key)
        )
      )
    )

  for (const { personId, sequence, email } of invitations) {
    if (sent.some(({ key }) => key === email.key)) {
      await database
        .update(meetingPeople)
        .set({ lastSequence: sequence })
        .where(
          and(
            eq(meetingPeople.meetingId, meetingId),
            eq(meetingPeople.personId, personId),
            or(
              isNull(meetingPeople.lastSequence),
              lt(meetingPeople.lastSequence, sequence)
            )
          )
        )
    }
  }
}
