import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { meetingPeople } from "@/db/schema"
import type { InvitationState } from "@/lib/meetings/invitation-state"
import type { SeenMeeting } from "@/lib/meetings/shown"
import { sendQueued } from "@/server/email/queued-email"

import { changeMeetings, holdConfirmed } from "./access"
import { lastTryTo, requestTo, triesOf, withAddresses } from "./meeting-emails"
import { readInvitable } from "./meeting-people"

export type Invitation = {
  personId: string
  // The version last meant for them.
  sequence: number
  isUpdate: boolean
  state: InvitationState
  // What it is sent again with.
  nextKey: string
}

// How the last email to everyone invited to a confirmed meeting went.
export async function invitationsOf(
  database: Reader,
  meetingId: string
): Promise<Invitation[]> {
  const invited = await database
    .select()
    .from(meetingPeople)
    .where(eq(meetingPeople.meetingId, meetingId))

  const tries = await triesOf(database, meetingId)

  return invited.map(({ personId, lastSequence, invitedSequence }) => {
    // Empty for whoever was invited before the app kept it: only the first was sent.
    const sequence = lastSequence ?? 0

    return {
      personId,
      sequence,
      isUpdate: sequence > (invitedSequence ?? 0),
      ...lastTryTo(tries, meetingId, { personId, sequence }),
    }
  })
}

// Those that did not go out, of the people who can still be invited: nobody who left the
// project, or only observes it now, is sent the meeting.
export const toSendAgain = (
  invitations: readonly Invitation[],
  invitable: readonly { id: string }[]
) =>
  invitations.filter(
    ({ personId, state }) =>
      state === "not_sent" && invitable.some(({ id }) => id === personId)
  )

// Sends the invitations that did not go out, each with the version last meant for its
// person. Changes nothing and tells nobody in the bell. Gives how many failed again.
export async function sendInvitationsAgain({
  ctx,
  input: seen,
  now = new Date(),
}: {
  ctx: ActionContext
  input: SeenMeeting
  now?: Date
}): Promise<{ notSent: number }> {
  const { projectId, meetingId } = seen

  const again = await changeMeetings({ ctx, projectId }, async (inside) => {
    const { transaction, project } = inside
    const meeting = await holdConfirmed(transaction, seen, now)
    const invitable = await readInvitable(transaction, projectId)
    const invitations = await invitationsOf(transaction, meetingId)
    const missing = toSendAgain(invitations, invitable)

    const persons = await withAddresses(
      transaction,
      missing.map(({ personId }) => personId)
    )

    const people = invitable.flatMap(({ id, name }) =>
      invitations.some(({ personId }) => personId === id) ? name : []
    )

    return persons.map((person) => {
      const { sequence, isUpdate, nextKey } = missing.find(
        ({ personId }) => personId === person.id
      )!

      return {
        personId: person.id,
        email: {
          ...requestTo(
            {
              projectId,
              meeting: { ...meeting, sequence },
              project: project.name,
              people,
              now,
            },
            person,
            isUpdate
          ),
          key: nextKey,
        },
      }
    })
  })

  await sendQueued(
    ctx,
    again.map(({ email }) => email)
  )

  const after = await invitationsOf(ctx.database, meetingId)

  return {
    notSent: again.filter(({ personId }) =>
      after.some(
        (each) => each.personId === personId && each.state === "not_sent"
      )
    ).length,
  }
}
