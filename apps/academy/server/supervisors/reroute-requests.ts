import type { TransactionContext } from "@imhogen/engine/context"
import { and, asc, eq } from "drizzle-orm"

import { supervisorRequests } from "@/db/schema"

import { moveLocked } from "./move-request"
import { lockGroup } from "./request-rows"
import { whyImhogen } from "./route-request"
import { teamOf } from "./team"
import type { SupervisorEmail } from "./tell"

// Sends the requests of a group that no contact may decide any more to IMHOGEN.
// It never moves one back. Call it in the transaction that adds or removes a
// contact, and send the emails it returns (sendSupervisorEmails) once that is
// saved.
export async function rerouteRequests({
  ctx: { transaction, actor },
  input: { groupId },
  now = new Date(),
}: {
  ctx: TransactionContext
  input: { groupId: string }
  now?: Date
}): Promise<SupervisorEmail[]> {
  await lockGroup(transaction, groupId)

  const withContact = await transaction
    .select()
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.groupId, groupId),
        eq(supervisorRequests.status, "waiting"),
        eq(supervisorRequests.waitsFor, "contact")
      )
    )
    .orderBy(asc(supervisorRequests.id))
    .for("no key update")

  const emails: SupervisorEmail[] = []

  for (const request of withContact) {
    const team = await teamOf(transaction, request.projectId)
    const reason = await whyImhogen(transaction, { ...request, team })

    if (reason) {
      emails.push(
        ...(await moveLocked(transaction, request, { actor, reason, now }))
      )
    }
  }

  return emails
}
