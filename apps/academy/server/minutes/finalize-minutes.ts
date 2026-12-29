import { payloadChanges, writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import {
  validateAgainst,
  ValidationError,
  type FieldError,
} from "@imhogen/engine/records/validate"
import { and, eq, inArray } from "drizzle-orm"

import { meetingMinutes, minutesAttendees, minutesItems } from "@/db/schema"
import { finalProblems } from "@/lib/minutes/complete"
import { tableOf } from "@/lib/gate"
import type { MinutesForm } from "@/lib/minutes/form"
import { formOf } from "@/lib/minutes/forms"
import { memberKey } from "@/lib/minutes/record-link"
import { textIn, typedRows } from "@/lib/minutes/rows"
import { whyNotFinalize } from "@/lib/minutes/steps"

import { changeFinal, type InFinal, type OneMinutes } from "./change-final"
import { lapseSuggestions } from "./decide-suggestion"
import { linkTargets } from "./link-targets"
import { assertMay, StaleMinutesError } from "./minutes-errors"
import {
  memberLabel,
  minutesPeople,
  namesOf,
  personLabel,
  type MinutesPeople,
} from "./minutes-people"
import {
  auditedValues,
  itemTables,
  valuesOf,
  withRows,
  type StoredMinutes,
} from "./minutes-values"
import { tellFinal } from "./tell-minutes"

const isSameCell = (one: FieldError) => (other: FieldError) =>
  one.field === other.field &&
  one.row === other.row &&
  one.column === other.column

// Everything that stops these minutes from being final: what the panel marks, and the
// form's own check of each answer.
function assertComplete(form: MinutesForm, stored: StoredMinutes) {
  const values = valuesOf(stored)
  const problems = finalProblems(form, values)

  // The highest numbers given are the app's own, which no form sends.
  const ofApp = new Set(
    form.definition.fields.flatMap(({ key, systemFilled }) =>
      systemFilled ? [key] : []
    )
  )

  const checked = validateAgainst(
    form.definition,
    Object.fromEntries(
      Object.entries(values).filter(([key]) => !ofApp.has(key))
    ),
    { forSubmit: true }
  )

  if (!checked.ok) {
    problems.push(
      ...checked.errors.filter((error) => !problems.some(isSameCell(error)))
    )
  }

  if (problems.length > 0) {
    throw new ValidationError(problems)
  }
}

// The minutes without the rows nobody typed in, which a draft may hold.
function withoutEmptyRows(
  form: MinutesForm,
  stored: StoredMinutes
): StoredMinutes {
  const values = valuesOf(stored)
  const rowsOf = (table: string) => typedRows(values, table)

  const ownTables = form.definition.fields.flatMap(({ key, type }) =>
    type === "table" && form.own.includes(key) ? [key] : []
  )

  const typedItems = new Set(
    itemTables.flatMap(({ table }) =>
      rowsOf(table).map(({ row }) => textIn(row, "id"))
    )
  )

  const typedAttendees = new Set(rowsOf("attendance").map(({ index }) => index))
  const { answers } = stored.minutes

  return {
    minutes: {
      ...stored.minutes,
      answers: {
        ...answers,
        ...Object.fromEntries(
          ownTables.map((table) => {
            const typed = new Set(rowsOf(table).map(({ index }) => index))

            return [
              table,
              tableOf(answers, table).filter((_row, index) => typed.has(index)),
            ]
          })
        ),
      },
    },
    attendees: stored.attendees.filter((_row, index) =>
      typedAttendees.has(index)
    ),
    items: stored.items.filter(({ id }) => typedItems.has(id)),
  }
}

// How everyone and everything the minutes name is called now, which is kept with them.
async function namesNow(
  { transaction, project, phases, actor }: InFinal,
  people: MinutesPeople,
  { minutes, items }: StoredMinutes
) {
  const ids = [
    actor,
    minutes.facilitatorId,
    minutes.noteTakerId,
    ...items.map(({ personId }) => personId),
  ].filter((id) => id !== null)

  // Someone who left has no role any more.
  const left = await namesOf(transaction, ids)

  const personNames = Object.fromEntries(
    [...left].map(([id, name]) => {
      const person = people.everyone.find((each) => each.id === id)

      return [id, person ? personLabel(person) : name]
    })
  )

  const targets = await linkTargets(transaction, project.id, phases)

  const now = new Map([
    ...targets.map(({ link, name }): [string, string] => [link, name]),
    ...people.students.map((person): [string, string] => [
      memberKey(person.id),
      memberLabel(person),
    ]),
  ])

  return {
    personNames,
    linkNames: Object.fromEntries(
      Object.entries(minutes.linkNames).map(([link, name]) => [
        link,
        now.get(link) ?? name,
      ])
    ),
    // Of the items whose record is called something else now.
    itemLinks: items.flatMap(({ id, link, linkName }) => {
      const name = link === null ? undefined : now.get(link)

      return name === undefined || name === linkName ? [] : [{ id, name }]
    }),
  }
}

// Makes a draft final: nobody changes its text again. `expectedSavedAt` is the copy the
// person saw, so a change they did not see is never locked. It touches no phase, no
// record and no signature.
export async function finalizeMinutes({
  ctx,
  input: { expectedSavedAt, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneMinutes & { expectedSavedAt: Date }
  now?: Date
}): Promise<void> {
  await changeFinal({ ctx, input }, async (inside) => {
    const { transaction, actor, minutes, doer, standing } = inside

    assertMay(whyNotFinalize({ ...minutes, standing }, doer))

    if (minutes.savedAt.getTime() !== expectedSavedAt.getTime()) {
      throw new StaleMinutesError()
    }

    const form = formOf(minutes.form)
    const stored = await withRows(transaction, minutes)

    assertComplete(form, stored)

    const next = withoutEmptyRows(form, stored)
    const people = await minutesPeople(transaction, input.projectId)
    const names = await namesNow(inside, people, next)
    const ofThese = eq(minutesItems.minutesId, minutes.id)

    // The rows first: once the minutes are final, the database refuses it.
    const emptyItems = stored.items
      .filter((item) => !next.items.includes(item))
      .map(({ id }) => id)

    const emptyPlaces = stored.attendees
      .filter((attendee) => !next.attendees.includes(attendee))
      .map(({ place }) => place)

    if (emptyItems.length > 0) {
      await transaction
        .delete(minutesItems)
        .where(and(ofThese, inArray(minutesItems.id, emptyItems)))
    }

    if (emptyPlaces.length > 0) {
      await transaction
        .delete(minutesAttendees)
        .where(
          and(
            eq(minutesAttendees.minutesId, minutes.id),
            inArray(minutesAttendees.place, emptyPlaces)
          )
        )
    }

    for (const { id, name } of names.itemLinks) {
      await transaction
        .update(minutesItems)
        .set({ linkName: name })
        .where(and(ofThese, eq(minutesItems.id, id)))
    }

    await transaction
      .update(meetingMinutes)
      .set({
        state: "finalized",
        answers: next.minutes.answers,
        linkNames: names.linkNames,
        personNames: names.personNames,
        supervisorName: people.confirmed?.name ?? null,
        finalizedBy: actor,
        finalizedAt: now,
      })
      .where(eq(meetingMinutes.id, minutes.id))

    await lapseSuggestions(inside, minutes.id, now)
    await tellFinal({ ...inside, people }, next.items)
    await writeAudit(
      transaction,
      {
        recordId: null,
        projectId: input.projectId,
        actor,
        action: "transitioned",
        at: now,
      },
      [
        {
          field: `minutes.${minutes.id}.state`,
          oldValue: "draft",
          newValue: "finalized",
        },
        ...payloadChanges(
          auditedValues(form, stored),
          auditedValues(form, next)
        ).map((change) => ({
          ...change,
          field: change.field.replace(/^payload/, `minutes.${minutes.id}`),
        })),
      ]
    )
  })
}
