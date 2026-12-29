import type { ActionContext } from "@imhogen/engine/context"
import { and, eq } from "drizzle-orm"

import { plans } from "@/db/plans"
import { closingCharges, closingPayments, workspaceLog } from "@/db/schema"
import { closingFeeMessages } from "@/lib/closing-payment"
import { planMessages } from "@/lib/plan-page"
import { passName, passOf } from "@/lib/plan-passes"
import { broughtIn, givenBack } from "@/lib/refunds"
import { withdrawAsks } from "@/server/closing-fee/ask-shares"
import { recordEarlier } from "@/server/closing-fee/earlier-charges"
import {
  belongsTo,
  type PlanPayment,
} from "@/server/closing-fee/payment-owner"
import { choiceText, unfinished } from "@/server/closing-fee/payment-rows"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { lockCharges } from "@/server/refunds/refund-rows"
import { workspaceNotFound } from "@/server/workspaces/workspace-errors"

import { assertMayStart, changeWorkspace, refuse } from "./change-workspace"
import { purchaseById } from "./purchase-rows"
import { tellOfPlan } from "./tell-of-plan"

const purchaseText = (payment: PlanPayment) =>
  `${passName(passOf(payment.bought))}, ${choiceText(payment)}`

// Ends a workspace's open purchase before it is settled. First asks the provider about
// unfinished charges, and refuses if one of them settled the purchase. Money that
// arrived or arrives later counts nothing and is listed for a refund. Everybody who paid
// gets a line in the bell. A new purchase can start at once.
export async function cancelPurchase({
  ctx,
  input: { workspaceId, purchaseId },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: { workspaceId: string; purchaseId: string }
  provider?: PaymentProvider
  now?: Date
}): Promise<void> {
  const { database } = ctx

  await assertMayStart(database, { workspaceId, actor: ctx.actor })

  if (provider) {
    await recordEarlier(
      { database, provider, now },
      { owner: { workspaceId }, refusal: closingFeeMessages.notChecked }
    )
  } else {
    const waiting = await database
      .select({ id: closingCharges.id })
      .from(closingCharges)
      .innerJoin(
        closingPayments,
        eq(closingPayments.id, closingCharges.paymentId)
      )
      .where(and(belongsTo({ workspaceId }), unfinished))
      .limit(1)

    if (waiting.length > 0) {
      throw refuse(closingFeeMessages.notChecked)
    }
  }

  await changeWorkspace(
    { ctx, workspaceId, starts: true },
    async ({ transaction, actor, workspace }) => {
      const row = await purchaseById(transaction, { workspaceId, purchaseId })

      if (!row) {
        throw workspaceNotFound()
      }

      if (row.settledAt) {
        throw refuse(planMessages.paidAlready)
      }

      if (row.endedAt) {
        throw refuse(planMessages.cancelledAlready)
      }

      await transaction
        .update(closingPayments)
        .set({ endedAt: now })
        .where(eq(closingPayments.id, row.id))

      await withdrawAsks(transaction, row)

      await transaction.insert(workspaceLog).values({
        workspaceId,
        actorId: actor,
        action: "purchase_cancelled",
        oldValue: purchaseText(row),
        newValue: null,
        createdAt: now,
      })

      // Whoever had everything back already is owed nothing.
      const owed = (await lockCharges(transaction, row.id)).filter(
        (charge) => broughtIn(charge) > givenBack(charge.refunds)
      )

      const planName = plans[passOf(row.bought).plan].name

      await tellOfPlan(transaction, {
        workspaceId,
        personIds: owed.map(({ personId }) => personId),
        kind: "plan_refunded",
        title: `The purchase of ${planName} for ${workspace.name} was cancelled`,
        text: "IMHOGEN will refund what you paid.",
      })
    }
  )
}
