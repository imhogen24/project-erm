import type { Transaction } from "@imhogen/engine/audit"
import { and, eq } from "drizzle-orm"

import { closingShareAsks, projectDetails } from "@/db/schema"
import { askOne } from "@/server/closing-fee/ask-shares"
import { lockWorkspace } from "@/server/closing-fee/payment-owner"
import type { QueuedEmail } from "@/server/email/queued-email"

import { mayStillBuy } from "./may-buy"
import { openPurchaseOf, planWordsOf } from "./purchase-rows"

// Asks a student who has just joined a project for their share of the plan its workspace
// is buying, unless they were asked already as a member. The caller holds the project,
// which is always locked before a workspace, and sends the emails once the change is
// saved.
export async function askNewMember(
  transaction: Transaction,
  {
    projectId,
    personId,
    now,
  }: { projectId: string; personId: string; now: Date }
): Promise<QueuedEmail[]> {
  const [details] = await transaction
    .select({ workspaceId: projectDetails.workspaceId })
    .from(projectDetails)
    .where(eq(projectDetails.projectId, projectId))

  await lockWorkspace(transaction, details!.workspaceId)

  const payment = await openPurchaseOf(transaction, details!.workspaceId)

  if (!payment?.isSplit || !(await mayStillBuy(transaction, payment, now))) {
    return []
  }

  const asked = await transaction
    .select({ id: closingShareAsks.id })
    .from(closingShareAsks)
    .where(
      and(
        eq(closingShareAsks.paymentId, payment.id),
        eq(closingShareAsks.personId, personId)
      )
    )

  return asked.length > 0
    ? []
    : askOne(transaction, {
        personId,
        payment,
        now,
        about: await planWordsOf(transaction, payment),
      })
}
