import { payloadChanges, writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"

import {
  validateAgainst,
  ValidationError,
} from "@imhogen/engine/records/validate"

import type { MinutesFormCode } from "@/db/minutes-lists"
import { meetingMinutes, minutesAttendees } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { formOf } from "@/lib/minutes/forms"
import { dayIn, zoneOr } from "@/lib/minutes/meeting-time"
import { isStudentRole, leaderOf } from "@/server/projects/project-people"

import { changeMinutes, whyNoneNew, type InMinutes } from "./access"
import {
  minutesPeople,
  rolesInFull,
  type MinutesPerson,
} from "./minutes-people"
import { auditedValues, withRows } from "./minutes-values"
import { titleProblem } from "./title"

export type NewMinutes = {
  projectId: string
  // The phase they belong to. Null for Project setup.
  workbook: Workbook | null
  form: MinutesFormCode
  // What is known of the meeting already, such as from a calendar. Left out, the title
  // is the form's name, the day is today and the times are empty.
  title?: string
  date?: string
  start?: string
  end?: string
  // The zone of the browser. Ghana's when it is left out or unknown.
  zone?: string
}

// What the draft of a planned meeting has in place of the team as it is now.
export type PlannedDraft = {
  meetingId: string
  // The attendance, in this order.
  people: readonly MinutesPerson[]
  facilitatorId: string
  noteTakerId: string
}

// Starts a draft: the one way minutes are made. Its attendance is the team as it is
// now, the leader leads the meeting and whoever starts it takes the notes.
export async function createMinutes({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: NewMinutes
  now?: Date
}): Promise<{ id: string }> {
  return changeMinutes({ ctx, projectId }, (inside) =>
    startDraft(inside, { input, now })
  )
}

// The same inside a transaction that is open already and holds the project and its
// phases, as changeMinutes does. `planned` is what a confirmed meeting knows.
export async function startDraft(
  inside: InMinutes,
  {
    input: { workbook, form: code, ...known },
    planned,
    now,
  }: {
    input: Omit<NewMinutes, "projectId">
    planned?: PlannedDraft
    now: Date
  }
): Promise<{ id: string }> {
  const { transaction, actor, project } = inside
  const projectId = project.id
  const refused = whyNoneNew(inside, workbook)

  if (refused) {
    throw refused
  }

  const form = formOf(code)

  const zone = zoneOr(known.zone)
  const title = known.title?.trim() || form.name
  const date = known.date ?? dayIn(now, zone)

  const checked = validateAgainst(
    form.definition,
    {
      title,
      date,
      ...(known.start !== undefined && { start: known.start }),
      ...(known.end !== undefined && { end: known.end }),
    },
    { forSubmit: false }
  )

  const problems = [
    ...(checked.ok ? [] : checked.errors),
    ...titleProblem(title),
  ]

  if (problems.length > 0) {
    throw new ValidationError(problems)
  }

  const { team, supervisor } = await minutesPeople(transaction, projectId)
  const attendees = planned?.people ?? team

  // From the team are the students and whoever accepted to supervise.
  const isFromTeam = (person: MinutesPerson) =>
    person.roles.some(isStudentRole) || person.id === supervisor?.id

  const facilitatorId = planned
    ? planned.facilitatorId
    : (await leaderOf(transaction, projectId))?.id

  const [minutes] = await transaction
    .insert(meetingMinutes)
    .values({
      projectId,
      workbook,
      form: code,
      title,
      date,
      startsAt: known.start,
      endsAt: known.end,
      timeZone: zone,
      meetingId: planned?.meetingId,
      facilitatorId,
      noteTakerId: planned?.noteTakerId ?? actor,
      createdBy: actor,
      createdAt: now,
      savedAt: now,
    })
    .returning()

  const { id } = minutes!

  if (attendees.length > 0) {
    await transaction.insert(minutesAttendees).values(
      attendees.map((person, place) => ({
        minutesId: id,
        place,
        personId: person.id,
        isFromTeam: isFromTeam(person),
        name: person.name,
        role: rolesInFull(person.roles),
        notes: "",
      }))
    )
  }

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "created" },
    [
      {
        field: `minutes.${id}`,
        oldValue: null,
        newValue: { form: code, workbook, state: "draft" },
      },
      ...payloadChanges(
        {},
        auditedValues(form, await withRows(transaction, minutes!))
      ).map((change) => ({
        ...change,
        field: change.field.replace(/^payload/, `minutes.${id}`),
      })),
    ]
  )

  return { id }
}
