import { writeAudit, type Change } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { eq } from "drizzle-orm"
import { isDeepStrictEqual } from "node:util"

import { meetings, type Meeting } from "@/db/schema"
import {
  meetingFields,
  meetingMessages,
  peopleProblem,
  type MeetingAnswers,
  type MeetingValues,
} from "@/lib/meetings/fields"
import type { SeenMeeting } from "@/lib/meetings/shown"
import { whyNoneNew, type InMinutes } from "@/server/minutes/access"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeMeetings, holdPlanned } from "./access"
import { meetingNotThere, plannedOtherwise, wrongField } from "./meeting-errors"
import {
  asInvitable,
  invitedTo,
  readInvitable,
  setInvited,
} from "./meeting-people"

// What the audit log keeps of a meeting.
export const auditedMeeting = (
  meeting: Pick<
    Meeting,
    | "state"
    | "workbook"
    | "form"
    | "title"
    | "date"
    | "startsAt"
    | "endsAt"
    | "timeZone"
    | "where"
    | "link"
    | "place"
    | "agenda"
  >,
  people: readonly string[]
): JsonObject => ({
  state: meeting.state,
  workbook: meeting.workbook,
  form: meeting.form,
  title: meeting.title,
  date: meeting.date,
  startsAt: meeting.startsAt,
  endsAt: meeting.endsAt,
  timeZone: meeting.timeZone,
  where: meeting.where,
  link: meeting.link,
  place: meeting.place,
  agenda: meeting.agenda,
  people: [...people].toSorted(),
})

export const meetingChange = (
  meetingId: string,
  oldValue: JsonObject | null,
  newValue: JsonObject | null
): Change => ({ field: `meetings.${meetingId}`, oldValue, newValue })

function checked(values: MeetingValues, now: Date): MeetingAnswers {
  const parsed = meetingFields(() => now).safeParse(values)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  return parsed.data
}

// The answers as they are stored, once the project allows them. Whoever planned it is
// invited while they may be.
async function allowed(
  inside: InMinutes,
  { people: picked, ...answers }: MeetingAnswers,
  plannerId: string
) {
  if (whyNoneNew(inside, answers.workbook)) {
    throw wrongField("belongsTo", meetingMessages.noNewMinutes)
  }

  const invitable = (
    await readInvitable(inside.transaction, inside.project.id)
  ).map(asInvitable)

  const people = invitable.some(({ id }) => id === plannerId)
    ? [...new Set([...picked, plannerId])]
    : picked

  const problem = peopleProblem({ form: answers.form, people }, invitable)

  if (problem) {
    throw wrongField("people", problem)
  }

  return { answers, people }
}

// Plans a meeting. Sent twice by one dialog, even at the same moment, it makes one and
// answers with it both times.
export async function planMeeting({
  ctx,
  input: { projectId, dialogId, values },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; dialogId: string; values: MeetingValues }
  now?: Date
}): Promise<{ id: string }> {
  return changeMeetings({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside

    if (!isUuid(dialogId)) {
      throw meetingNotThere()
    }

    // The first answer may have been lost. What was in time then is in time now, also once
    // the start has passed.
    const [made] = await transaction
      .select({ plannedAt: meetings.plannedAt })
      .from(meetings)
      .where(eq(meetings.dialogId, dialogId))

    const { answers, people } = await allowed(
      inside,
      checked(values, made?.plannedAt ?? now),
      actor
    )

    if (made) {
      return sameMeeting(inside, dialogId, { answers, people })
    }

    // Left out when the same dialog made it at this very moment.
    const [meeting] = await transaction
      .insert(meetings)
      .values({
        ...answers,
        projectId,
        dialogId,
        plannedBy: actor,
        plannedAt: now,
      })
      .onConflictDoNothing({ target: meetings.dialogId })
      .returning()

    if (!meeting) {
      return sameMeeting(inside, dialogId, { answers, people })
    }

    await setInvited(transaction, meeting.id, people)
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "created" },
      [meetingChange(meeting.id, null, auditedMeeting(meeting, people))]
    )

    return { id: meeting.id }
  })
}

// The meeting this dialog made already, if it says the same.
async function sameMeeting(
  { transaction, actor, project }: InMinutes,
  dialogId: string,
  { answers, people }: Awaited<ReturnType<typeof allowed>>
): Promise<{ id: string }> {
  const [made] = await transaction
    .select()
    .from(meetings)
    .where(eq(meetings.dialogId, dialogId))

  const isSame =
    made?.projectId === project.id &&
    made.plannedBy === actor &&
    isDeepStrictEqual(
      auditedMeeting(made, await invitedTo(transaction, made.id)),
      auditedMeeting({ ...answers, state: "planned" }, people)
    )

  if (!isSame) {
    throw plannedOtherwise()
  }

  return { id: made.id }
}

// Changes a meeting that is only planned, also once its start has passed.
export async function changeMeeting({
  ctx,
  input: { values, ...seen },
  now = new Date(),
}: {
  ctx: ActionContext
  input: SeenMeeting & { values: MeetingValues }
  now?: Date
}): Promise<void> {
  const { projectId } = seen

  await changeMeetings({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside
    const meeting = await holdPlanned(transaction, seen)

    const { answers, people } = await allowed(
      inside,
      checked(values, now),
      meeting.plannedBy
    )

    const before = auditedMeeting(
      meeting,
      await invitedTo(transaction, meeting.id)
    )

    const after = auditedMeeting({ ...meeting, ...answers }, people)

    if (isDeepStrictEqual(before, after)) {
      return
    }

    await transaction
      .update(meetings)
      .set({ ...answers, version: meeting.version + 1 })
      .where(eq(meetings.id, meeting.id))
    await setInvited(transaction, meeting.id, people)
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "updated" },
      [meetingChange(meeting.id, before, after)]
    )
  })
}

// Deletes a meeting that is only planned. Nobody is told, as nobody was invited yet. It
// needs no plan, so one that is left over can go after a plan ended.
export async function deleteMeeting({
  ctx,
  input: seen,
}: {
  ctx: ActionContext
  input: SeenMeeting
}): Promise<void> {
  const { projectId } = seen

  await changeMeetings(
    { ctx, projectId, needsPlan: false },
    async ({ transaction, actor }) => {
      const meeting = await holdPlanned(transaction, seen)
      const people = await invitedTo(transaction, meeting.id)

      // Who was invited goes with it.
      await transaction.delete(meetings).where(eq(meetings.id, meeting.id))
      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated" },
        [meetingChange(meeting.id, auditedMeeting(meeting, people), null)]
      )
    }
  )
}
