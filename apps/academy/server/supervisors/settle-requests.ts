import type { TransactionContext } from "@imhogen/engine/context"
import { systemActor } from "@imhogen/engine/system"
import { and, asc, eq } from "drizzle-orm"

import { supervisorRequests } from "@/db/schema"
import { type QueuedEmail } from "@/server/email/queued-email"

import { invitedStudentsOf } from "./invited-students"
import { isStudent } from "./is-student"
import { decide, lockGroup } from "./request-rows"
import { isConfirmedByList } from "./route-request"
import { teamOf } from "./team"
import { tellDecided } from "./tell"

// Confirms the waiting requests of a group for one email that the group's list
// now confirms, and tells each project's leader. Call it in the transaction
// that puts the email on the list, and send the emails it returns
// (sendQueued) once that is saved. The app decides here, so the
// System is the one who confirms.
export async function settleRequests({
  ctx: { transaction },
  input: { groupId, email },
  now = new Date(),
}: {
  ctx: Pick<TransactionContext, "transaction">
  input: { groupId: string; email: string }
  now?: Date
}): Promise<QueuedEmail[]> {
  await lockGroup(transaction, groupId)

  const waiting = await transaction
    .select()
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.groupId, groupId),
        eq(supervisorRequests.supervisorEmail, email.toLowerCase()),
        eq(supervisorRequests.status, "waiting")
      )
    )
    .orderBy(asc(supervisorRequests.id))
    .for("no key update")

  const emails: QueuedEmail[] = []

  for (const request of waiting) {
    const team = await teamOf(transaction, request.projectId)

    if (
      (await isConfirmedByList(transaction, { ...request, team })) &&
      !(await isStudent(transaction, {
        email: request.supervisorEmail,
        phone: request.supervisorPhone,
        invitedStudents: await invitedStudentsOf(
          transaction,
          request.projectId
        ),
      }))
    ) {
      const confirmed = await decide(transaction, request, {
        actor: systemActor,
        now,
      })

      emails.push(...(await tellDecided(transaction, confirmed)))
    }
  }

  return emails
}
