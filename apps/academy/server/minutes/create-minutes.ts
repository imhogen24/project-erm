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
import { leaderOf } from "@/server/projects/project-people"

import { changeMinutes, whyNoneNew } from "./access"
import { noSuchForm } from "./minutes-errors"
import { minutesPeople, rolesInFull } from "./minutes-people"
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

// Starts a draft: the one way minutes are made. Its attendance is the team as it is
// now, the leader leads the meeting and whoever starts it takes the notes.
export async function createMinutes({
  ctx,
  input: { projectId, workbook, form: code, ...known },
  now = new Date(),
}: {
  ctx: ActionContext
  input: NewMinutes
  now?: Date
}): Promise<{ id: string }> {
  return changeMinutes({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside
    const refused = whyNoneNew(inside, workbook)

    if (refused) {
      throw refused
    }

    const form = formOf(code)

    if (!form) {
      throw noSuchForm()
    }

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

    const { team } = await minutesPeople(transaction, projectId)
    const leader = await leaderOf(transaction, projectId)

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
        facilitatorId: leader?.id,
        noteTakerId: actor,
        createdBy: actor,
        createdAt: now,
        savedAt: now,
      })
      .returning()

    const { id } = minutes!

    if (team.length > 0) {
      await transaction.insert(minutesAttendees).values(
        team.map((person, place) => ({
          minutesId: id,
          place,
          personId: person.id,
          isFromTeam: true,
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
  })
}
