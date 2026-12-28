import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { closingPayments } from "@/db/schema"
import { closingFeeMessages } from "@/lib/closing-payment"
import { planMessages } from "@/lib/plan-page"
import { askForShares, withdrawAsks } from "@/server/closing-fee/ask-shares"
import { recordEarlier } from "@/server/closing-fee/earlier-charges"
import { isOfPlan } from "@/server/closing-fee/payment-owner"
import { countedFor } from "@/server/closing-fee/payment-rows"
import { sendQueued } from "@/server/email/queued-email"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"

import { assertMayStart, changeWorkspace, refuse } from "./change-workspace"
import { checkedPurchase, logPurchase, type Buying } from "./checked-choice"
import { openPayable, planWordsOf } from "./purchase-rows"

// Changes what a started purchase buys and how it is paid, on the price of today, until
// money has counted. So the provider is asked first about charges that are not finished.
// It stays the same payment: money that is on its way counts towards it. One that is split
// is asked for afresh.
export async function changePurchase({
  ctx,
  input: { workspaceId, purchaseId, ...buying },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: Buying & { purchaseId: string }
  provider?: PaymentProvider
  now?: Date
}): Promise<void> {
  const { database } = ctx

  await assertMayStart(database, { workspaceId, actor: ctx.actor })

  if (!provider) {
    throw refuse(planMessages.cannotBuy)
  }

  await recordEarlier(
    { database, provider, now },
    { owner: { workspaceId }, refusal: closingFeeMessages.notChecked }
  )

  const emails = await changeWorkspace(
    { ctx, workspaceId, starts: true },
    async ({ transaction, actor, workspace }) => {
      const payment = await openPayable(transaction, {
        workspaceId,
        purchaseId,
      })

      if ((await countedFor(transaction, payment.id)) > 0) {
        throw refuse(planMessages.partPaid)
      }

      const chosen = await checkedPurchase(transaction, workspace, buying, now)

      if (
        chosen.bought === payment.bought &&
        chosen.isSplit === payment.isSplit
      ) {
        return []
      }

      const [changed] = await transaction
        .update(closingPayments)
        .set(chosen)
        .where(eq(closingPayments.id, payment.id))
        .returning()

      if (!changed || !isOfPlan(changed)) {
        throw new Error("The purchase was not saved.")
      }

      await logPurchase(transaction, {
        workspaceId,
        actor,
        before: payment,
        after: changed,
        now,
      })
      await withdrawAsks(transaction, payment)

      return askForShares(transaction, {
        payment: changed,
        actor,
        now,
        about: await planWordsOf(transaction, changed),
      })
    }
  )

  await sendQueued(ctx, emails)
}
