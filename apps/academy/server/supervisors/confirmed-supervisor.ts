import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { systemActor } from "@imhogen/engine/system"
import { and, eq } from "drizzle-orm"

import { people, supervisorRequests } from "@/db/schema"

import { isStudent, type InvitedStudents } from "./is-student"
import { decide, lockRequest } from "./request-rows"
import { STUDENT_MESSAGE } from "./supervisor-errors"
import { sendSupervisorEmails, tellDecided } from "./tell"

async function confirmedRequestOf(database: Reader, projectId: string) {
  const [request] = await database
    .select()
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.projectId, projectId),
        eq(supervisorRequests.status, "confirmed")
      )
    )

  return request
}

// Whether this person is the project's confirmed supervisor now. Call it before
// every approval, in the same transaction: a person confirmed last month may
// have become a student since.
export async function isConfirmedSupervisor(
  database: Reader,
  {
    projectId,
    personId,
    invitedStudents,
  }: { projectId: string; personId: string; invitedStudents?: InvitedStudents }
): Promise<boolean> {
  const request = await confirmedRequestOf(database, projectId)

  const [person] = await database
    .select({ email: people.email, emailVerified: people.emailVerified })
    .from(people)
    .where(eq(people.id, personId))

  return (
    request !== undefined &&
    person !== undefined &&
    person.emailVerified &&
    person.email.toLowerCase() === request.supervisorEmail &&
    !(await isStudent(database, {
      email: request.supervisorEmail,
      phone: request.supervisorPhone,
      personId,
      invitedStudents,
    }))
  )
}

// Checks a project's confirmed supervisor against the student rule again. Call
// it after the supervisor accepts, or a student joins the team, once that is
// saved. If they now match a student, the request becomes refused, and the
// student who asked and IMHOGEN's staff are told. Returns whether it refused
// them.
export async function recheckSupervisor({
  ctx,
  input: { projectId, invitedStudents },
  now = new Date(),
}: {
  ctx: Omit<ActionContext, "actor">
  input: { projectId: string; invitedStudents?: InvitedStudents }
  now?: Date
}): Promise<boolean> {
  const emails = await ctx.database.transaction(async (transaction) => {
    const found = await confirmedRequestOf(transaction, projectId)

    if (!found) {
      return undefined
    }

    const { request } = await lockRequest(transaction, found.id)

    if (
      request.status !== "confirmed" ||
      !(await isStudent(transaction, {
        email: request.supervisorEmail,
        phone: request.supervisorPhone,
        invitedStudents,
      }))
    ) {
      return undefined
    }

    const refused = await decide(transaction, request, {
      actor: systemActor,
      now,
      refusedBecause: STUDENT_MESSAGE,
    })

    return tellDecided(transaction, refused, { alsoStaff: true })
  })

  await sendSupervisorEmails(ctx, emails ?? [])

  return emails !== undefined
}
