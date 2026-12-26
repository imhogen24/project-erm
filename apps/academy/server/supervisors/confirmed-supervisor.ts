import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { systemActor } from "@imhogen/engine/system"
import { eq } from "drizzle-orm"

import { people } from "@/db/schema"
import { sendQueued } from "@/server/email/queued-email"
import { lockProject } from "@/server/projects/with-project"

import { invitedStudentsOf } from "./invited-students"
import { isStudent } from "./is-student"
import { chooseAfterRefusal } from "./replacements"
import { confirmedRequestOf, decide, lockRequest } from "./request-rows"
import { STUDENT_MESSAGE } from "./supervisor-errors"
import { tellDecided } from "./tell"

// Whether this person is the project's confirmed supervisor now. Call it before
// every approval, in the same transaction: a person confirmed last month may
// have become a student since.
export async function isConfirmedSupervisor(
  database: Reader,
  { projectId, personId }: { projectId: string; personId: string }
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
      invitedStudents: await invitedStudentsOf(database, projectId),
    }))
  )
}

// The same, and holds the confirmed request until the transaction ends, so nobody
// ends it while its supervisor decides something. The caller has the project
// locked, which comes first.
export async function holdConfirmedSupervisor(
  transaction: Transaction,
  { projectId, personId }: { projectId: string; personId: string }
): Promise<boolean> {
  const request = await confirmedRequestOf(transaction, projectId)

  if (request) {
    await lockRequest(transaction, request.id)
  }

  return isConfirmedSupervisor(transaction, { projectId, personId })
}

// Checks a project's confirmed supervisor against the student rule again. Call
// it after the supervisor accepts, or a student joins the team, once that is
// saved. If they now match a student, the request becomes refused, and the
// project's leader and IMHOGEN's staff are told. Once the first phase has opened,
// the next supervisor is chosen as a replacement, and those who may choose are
// told too. Returns whether it refused them.
export async function recheckSupervisor({
  ctx,
  input: { projectId },
  now = new Date(),
}: {
  ctx: Omit<ActionContext, "actor">
  input: { projectId: string }
  now?: Date
}): Promise<boolean> {
  const emails = await ctx.database.transaction(async (transaction) => {
    await lockProject(transaction, projectId)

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
        invitedStudents: await invitedStudentsOf(transaction, projectId),
      }))
    ) {
      return undefined
    }

    const refused = await decide(transaction, request, {
      actor: systemActor,
      now,
      refusedBecause: STUDENT_MESSAGE,
    })

    const isToChoose = await chooseAfterRefusal(transaction, refused, now)

    return tellDecided(transaction, refused, { alsoStaff: true, isToChoose })
  })

  await sendQueued(ctx, emails ?? [])

  return emails !== undefined
}
