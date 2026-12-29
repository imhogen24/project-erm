import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { meetings, type Meeting } from "@/db/schema"
import {
  cancelMeetingFields,
  type CancelMeetingFields,
} from "@/lib/meetings/cancel-fields"
import type { SeenMeeting } from "@/lib/meetings/shown"
import { isUntouchedDraft } from "@/lib/meetings/untouched-draft"
import { formOf } from "@/lib/minutes/forms"
import { meetingPath } from "@/lib/project-paths"
import { sendQueued, type QueuedEmail } from "@/server/email/queued-email"
import { whyShut, type InMinutes } from "@/server/minutes/access"
import { deleteDraft } from "@/server/minutes/delete-minutes"
import { holdDraftOf } from "@/server/minutes/follow-meeting"
import { minutesPeople } from "@/server/minutes/minutes-people"
import { valuesOf, withRows } from "@/server/minutes/minutes-values"
import { tellPeople } from "@/server/projects/tell-people"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeMeetings, holdConfirmed } from "./access"
import { cancellationTo, withAddresses } from "./meeting-emails"
import { invitedTo, noteSequence } from "./meeting-people"
import { auditedMeeting, meetingChange } from "./save-meeting"

type Cancel = {
  ctx: ActionContext
  input: SeenMeeting & CancelMeetingFields
  now?: Date
}

// Only while the project is under way, and only what nobody has written in.
async function deleteUntouched(
  inside: InMinutes,
  meeting: Meeting,
  invited: readonly string[]
): Promise<void> {
  const { transaction } = inside

  if (whyShut(inside)) {
    return
  }

  const minutes = await holdDraftOf(transaction, meeting.id)

  if (
    minutes &&
    isUntouchedDraft({
      form: formOf(minutes.form),
      values: valuesOf(await withRows(transaction, minutes)),
      meeting,
      invited,
    })
  ) {
    await deleteDraft(inside, minutes)
  }
}

// Cancels a confirmed meeting before its start, for good. It needs no plan and no open
// project. Gives the cancellations, which only cancelMeeting sends, so the seed can leave
// them out.
export async function saveCancellation({
  ctx,
  input: { reason: typed, ...seen },
  now = new Date(),
}: Cancel): Promise<QueuedEmail[]> {
  const { projectId, meetingId } = seen

  return changeMeetings(
    { ctx, projectId, needsPlan: false, alsoShut: true },
    async (inside) => {
      const { transaction, actor } = inside
      const meeting = await holdConfirmed(transaction, seen, now)
      const parsed = cancelMeetingFields.safeParse({ reason: typed })

      if (!parsed.success) {
        throw invalidInput(parsed.error)
      }

      const { reason } = parsed.data
      const invited = await invitedTo(transaction, meetingId)
      const sequence = meeting.sequence + 1

      const [cancelled] = await transaction
        .update(meetings)
        .set({
          state: "cancelled",
          version: meeting.version + 1,
          sequence,
          cancelledBy: actor,
          cancelledAt: now,
          cancelReason: reason,
        })
        .where(eq(meetings.id, meetingId))
        .returning()

      await noteSequence(transaction, meetingId, invited, {
        lastSequence: sequence,
      })
      await deleteUntouched(inside, meeting, invited)

      const { everyone } = await minutesPeople(transaction, projectId)
      const isHere = (id: string) => everyone.some((person) => person.id === id)

      await tellPeople(
        { transaction, actor, projectId },
        {
          to: invited.filter(isHere).map((id) => ({ id })),
          kind: "meeting",
          title: `Meeting cancelled: ${meeting.title}`,
          text: reason,
          path: meetingPath(projectId, meetingId),
        }
      )
      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "transitioned" },
        [
          meetingChange(meetingId, auditedMeeting(meeting, invited), {
            ...auditedMeeting(cancelled!, invited),
            cancelReason: reason,
          }),
        ]
      )

      return (await withAddresses(transaction, invited)).map((person) =>
        cancellationTo(
          { projectId, meeting: cancelled!, reason, now },
          person,
          isHere(person.id)
        )
      )
    }
  )
}

// The same, then everyone invited gets a cancellation. One that fails undoes nothing.
export async function cancelMeeting(cancel: Cancel): Promise<void> {
  await sendQueued(cancel.ctx, await saveCancellation(cancel))
}
