import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, exists, inArray, or, sql } from "drizzle-orm"

import {
  people,
  personProfiles,
  personProjectRoles,
  studentRoles,
} from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import { phoneNumber } from "@/lib/phone-number"

// Students invited to a team who have no account yet. The caller knows them.
export type InvitedStudents = { emails: string[]; phones: string[] }

export type PossibleSupervisor = {
  email: string
  phone?: string | null
  // Their account, when the caller knows it. The one with their email is
  // always checked.
  personId?: string
  invitedStudents?: InvitedStudents
}

// `inboxOf` as the database works it out.
const inbox = sql`regexp_replace(lower(${people.email}), '^([^+@]+)[+][^@]*@', '\\1@')`

const holdsStudentRole = (database: Reader) =>
  exists(
    database
      .select({ personId: personProjectRoles.personId })
      .from(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.personId, people.id),
          inArray(personProjectRoles.role, [...studentRoles])
        )
      )
  )

// Someone counts as a student when they said so, or hold a student role on any
// project, whatever they said.
const countsAsStudent = (database: Reader) =>
  or(eq(personProfiles.persona, "student"), holdsStudentRole(database))

// Whether this account is a student on any team, whatever they said they are.
export async function isStudentOnTeam(
  database: Reader,
  personId: string
): Promise<boolean> {
  const [student] = await database
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.id, personId), holdsStudentRole(database)))

  return student !== undefined
}

// Whether this one account is a student's.
export async function isStudentAccount(
  database: Reader,
  personId: string
): Promise<boolean> {
  const [student] = await database
    .select({ id: people.id })
    .from(people)
    .leftJoin(personProfiles, eq(personProfiles.personId, people.id))
    .where(and(eq(people.id, personId), countsAsStudent(database)))

  return student !== undefined
}

// The student rule: no student ever supervises. True when the person's email,
// phone or account matches any student in Academy, or a student invited to the
// team. Every step that makes or keeps someone a supervisor calls this one.
export async function isStudent(
  database: Reader,
  {
    email,
    phone,
    personId,
    invitedStudents = { emails: [], phones: [] },
  }: PossibleSupervisor
): Promise<boolean> {
  const theirInbox = inboxOf(email)

  const isTheirs = or(
    eq(inbox, theirInbox),
    personId ? eq(people.id, personId) : undefined
  )

  const own = await database
    .select({ phone: personProfiles.phone })
    .from(people)
    .innerJoin(personProfiles, eq(personProfiles.personId, people.id))
    .where(isTheirs)

  // The phone typed for them and the one in their own profile.
  const phones = [
    phone ? phoneNumber(phone) : undefined,
    ...own.map((profile) => profile.phone),
  ].filter((each) => each !== undefined)

  const invitedPhones = invitedStudents.phones.map(phoneNumber)

  if (
    invitedStudents.emails.some((each) => inboxOf(each) === theirInbox) ||
    phones.some((each) => invitedPhones.includes(each))
  ) {
    return true
  }

  const [student] = await database
    .select({ id: people.id })
    .from(people)
    .leftJoin(personProfiles, eq(personProfiles.personId, people.id))
    .where(
      and(
        countsAsStudent(database),
        or(isTheirs, inArray(personProfiles.phone, phones))
      )
    )
    .limit(1)

  return student !== undefined
}
