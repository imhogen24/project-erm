import type { ActionContext } from "@imhogen/engine/context"

import { closingPayments } from "@/db/schema"
import { planMessages } from "@/lib/plan-page"
import { askForShares } from "@/server/closing-fee/ask-shares"
import { isOfPlan } from "@/server/closing-fee/payment-owner"
import { sendQueued } from "@/server/email/queued-email"

import { changeWorkspace, refuse } from "./change-workspace"
import { checkedPurchase, logPurchase, type Buying } from "./checked-choice"
import { openPurchaseOf, planWordsOf } from "./purchase-rows"

// Starts the purchase of a plan, on the price of today. When it is split, every student in
// the workspace is asked for their share. A workspace has one unsettled purchase at a
// time: a second one is refused, but the same person's same choice sent twice changes
// nothing.
export async function startPurchase({
  ctx,
  input: { workspaceId, ...buying },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Buying
  now?: Date
}): Promise<void> {
  const emails = await changeWorkspace(
    { ctx, workspaceId, starts: true },
    async ({ transaction, actor, workspace }) => {
      const chosen = await checkedPurchase(transaction, workspace, buying, now)
      const open = await openPurchaseOf(transaction, workspaceId)

      if (open) {
        if (
          open.startedBy === actor &&
          open.bought === chosen.bought &&
          open.isSplit === chosen.isSplit
        ) {
          return []
        }

        throw refuse(planMessages.startedAlready)
      }

      const [payment] = await transaction
        .insert(closingPayments)
        .values({ ...chosen, workspaceId, startedBy: actor, startedAt: now })
        .returning()

      if (!payment || !isOfPlan(payment)) {
        throw new Error("The purchase was not saved.")
      }

      await logPurchase(transaction, {
        workspaceId,
        actor,
        after: payment,
        now,
      })

      return askForShares(transaction, {
        payment,
        actor,
        now,
        about: await planWordsOf(transaction, payment),
      })
    }
  )

  await sendQueued(ctx, emails)
}
