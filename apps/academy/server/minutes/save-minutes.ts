import { isDeepStrictEqual } from "node:util"

import { payloadChanges, writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { idsGivenBy } from "@imhogen/engine/records/kept-ids"
import { eq } from "drizzle-orm"

import { meetingMinutes, minutesAttendees, minutesItems } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { linkColumns } from "@/lib/minutes/form"
import { formOf } from "@/lib/minutes/forms"
import { textIn } from "@/lib/minutes/rows"

import { changeMinutes, minutesOf, type InMinutes } from "./access"
import { checkedMinutes } from "./checked-minutes"
import { linkTargets } from "./link-targets"
import { NoDraftError, StaleMinutesError } from "./minutes-errors"
import { minutesPeople } from "./minutes-people"
import {
  auditedValues,
  linkNamesOf,
  valuesOf,
  withRows,
} from "./minutes-values"
import { readSigning, signOffsAfter } from "./sign-offs"

export type SavedMinutes = {
  id: string
  savedAt: Date
  // The ID of every row, by table, in their order.
  givenIds: Record<string, string[]>
}

type SaveInput = {
  projectId: string
  minutesId: string
  values: JsonObject
  // When the copy it was typed over was saved.
  expectedSavedAt: Date
}

// Saves a draft as it is typed. It can be incomplete. A save on an older copy than the
// last one is refused. Nothing here reads or writes the phase's records or signatures.
export const saveMinutes = ({
  ctx,
  input: { projectId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: SaveInput
  now?: Date
}): Promise<SavedMinutes> =>
  changeMinutes({ ctx, projectId }, (inside) => saveInside(inside, input, now))

// The same inside a transaction that is open already and holds the project and its
// phases, as changeMinutes does. Whatever writes in a draft goes through here.
export async function saveInside(
  inside: InMinutes,
  { minutesId, values, expectedSavedAt }: Omit<SaveInput, "projectId">,
  now: Date
): Promise<SavedMinutes> {
  const projectId = inside.project.id
  const { transaction, actor, phases } = inside

  const minutes = await minutesOf(transaction, inside, minutesId, {
    hold: true,
  })

  if (minutes.state !== "draft") {
    throw new NoDraftError()
  }

  if (minutes.savedAt.getTime() !== expectedSavedAt.getTime()) {
    throw new StaleMinutesError()
  }

  const form = formOf(minutes.form)

  const stored = await withRows(transaction, minutes)
  const linked = new Set(Object.keys(linkNamesOf(stored)))

  // What can be picked is only looked up for a link that is new.
  const picksNew = linkColumns(form)
    .flatMap((table) => tableOf(values, table))
    .map((row) => textIn(row, "link"))
    .some((link) => link !== "" && !linked.has(link))

  const signing = await readSigning(inside, form, values)

  const next = checkedMinutes(form, signing?.values ?? values, {
    stored,
    track: inside.project.serviceTrack,
    people: await minutesPeople(transaction, projectId),
    targets: picksNew ? await linkTargets(transaction, projectId, phases) : [],
    by: actor,
    now,
  })

  if (signing) {
    next.minutes.signOffs = signOffsAfter(signing, {
      kept: minutes.signOffs,
      before: minutes.answers,
      after: next.minutes.answers,
      by: actor,
      now,
    })
  }

  const givenIds = idsGivenBy(form.definition, valuesOf(next)) ?? {}

  if (isDeepStrictEqual(next, stored)) {
    return { id: minutes.id, savedAt: minutes.savedAt, givenIds }
  }

  // Always later than the last save, so a save made over it can be told apart.
  const savedAt = new Date(
    Math.max(now.getTime(), minutes.savedAt.getTime() + 1)
  )

  const { id, ...columns } = next.minutes

  await transaction
    .update(meetingMinutes)
    .set({ ...columns, savedAt })
    .where(eq(meetingMinutes.id, id))
  await transaction
    .delete(minutesAttendees)
    .where(eq(minutesAttendees.minutesId, id))
  await transaction.delete(minutesItems).where(eq(minutesItems.minutesId, id))

  if (next.attendees.length > 0) {
    await transaction.insert(minutesAttendees).values(next.attendees)
  }

  if (next.items.length > 0) {
    await transaction.insert(minutesItems).values(next.items)
  }

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated" },
    payloadChanges(auditedValues(form, stored), auditedValues(form, next)).map(
      (change) => ({
        ...change,
        field: change.field.replace(/^payload/, `minutes.${id}`),
      })
    )
  )

  return { id, savedAt, givenIds }
}
