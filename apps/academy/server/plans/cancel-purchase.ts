import type { ActionContext } from "@imhogen/engine/context"
import { notify } from "@imhogen/engine/notifications/notifications"
import { and, eq } from "drizzle-orm"

import { plans } from "@/db/plans"
import { closingCharges, closingPayments, workspaceLog } from "@/db/schema"
import { closingFeeMessages } from "@/lib/closing-payment"
import { planMessages, planPath } from "@/lib/plan-page"
import { passName, passOf } from "@/lib/plan-passes"
import { withdrawAsks } from "@/server/closing-fee/ask-shares"
import { recordEarlier } from "@/server/closing-fee/earlier-charges"
import {
  belongsTo,
  isOfPlan,
  type PlanPayment,
} from "@/server/closing-fee/payment-owner"
import { choiceText, unfinished } from "@/server/closing-fee/payment-rows"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { workspaceNotFound } from "@/server/workspaces/workspace-errors"

import { assertMayStart, changeWorkspace, refuse } from "./change-workspace"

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
      const [row] = await transaction
        .select()
        .from(closingPayments)
        .where(
          and(belongsTo({ workspaceId }), eq(closingPayments.id, purchaseId))
        )

      if (!row || !isOfPlan(row)) {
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

      const paid = await transaction
        .select({ personId: closingCharges.personId })
        .from(closingCharges)
        .where(
          and(
            eq(closingCharges.paymentId, row.id),
            eq(closingCharges.state, "paid")
          )
        )

      const personIds = [...new Set(paid.map(({ personId }) => personId))]

      if (personIds.length > 0) {
        const planName = plans[passOf(row.bought).plan].name

        await notify(transaction, {
          personIds,
          kind: "plan_refunded",
          title: `The purchase of ${planName} for ${workspace.name} was cancelled`,
          text: "IMHOGEN will refund what you paid.",
          path: planPath(workspaceId),
        })
      }
    }
  )
}
