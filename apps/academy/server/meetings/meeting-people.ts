import type { Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, inArray } from "drizzle-orm"

import { meetingPeople } from "@/db/schema"
import type { Invitable } from "@/lib/meetings/fields"
import {
  minutesPeople,
  rolesInFull,
  type MinutesPeople,
  type MinutesPerson,
} from "@/server/minutes/minutes-people"
import {
  helpsFromOutside,
  isStudentRole,
} from "@/server/projects/project-people"

// Who can be invited to a meeting now, in the order of the minutes: the students, whoever
// accepted to supervise, and those who help from outside the team. Never an observer.
export function invitableOf({
  everyone,
  supervisor,
}: MinutesPeople): MinutesPerson[] {
  return everyone.filter(
    (person) =>
      person.id === supervisor?.id ||
      person.roles.some((role) => isStudentRole(role) || helpsFromOutside(role))
  )
}

export const asInvitable = (person: MinutesPerson): Invitable => ({
  id: person.id,
  name: person.name,
  role: rolesInFull(person.roles),
  isStudent: person.roles.some(isStudentRole),
})

export async function readInvitable(
  database: Reader,
  projectId: string
): Promise<MinutesPerson[]> {
  return invitableOf(await minutesPeople(database, projectId))
}

export async function invitedTo(
  database: Reader,
  meetingId: string
): Promise<string[]> {
  const rows = await database
    .select({ id: meetingPeople.personId })
    .from(meetingPeople)
    .where(eq(meetingPeople.meetingId, meetingId))

  // Always in one order, so the audit log shows only what changed.
  return rows.map(({ id }) => id).toSorted()
}

// How many are invited to each of these meetings.
export async function countInvited(
  database: Reader,
  meetingIds: readonly string[]
): Promise<Map<string, number>> {
  const rows =
    meetingIds.length === 0
      ? []
      : await database
          .select({ meetingId: meetingPeople.meetingId })
          .from(meetingPeople)
          .where(inArray(meetingPeople.meetingId, [...meetingIds]))

  const counts = new Map<string, number>()

  for (const { meetingId } of rows) {
    counts.set(meetingId, (counts.get(meetingId) ?? 0) + 1)
  }

  return counts
}

// Whoever is invited, in place of those who were.
export async function setInvited(
  transaction: Transaction,
  meetingId: string,
  personIds: readonly string[]
): Promise<void> {
  await transaction
    .delete(meetingPeople)
    .where(eq(meetingPeople.meetingId, meetingId))
  await transaction
    .insert(meetingPeople)
    .values(personIds.map((personId) => ({ meetingId, personId })))
}

// Keeps which version of a meeting was sent to each of these people, who are all invited
// already.
export async function noteSequence(
  transaction: Transaction,
  meetingId: string,
  personIds: readonly string[],
  sequences: { lastSequence: number; invitedSequence?: number }
): Promise<void> {
  if (personIds.length > 0) {
    await transaction
      .update(meetingPeople)
      .set(sequences)
      .where(
        and(
          eq(meetingPeople.meetingId, meetingId),
          inArray(meetingPeople.personId, [...personIds])
        )
      )
  }
}
