import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notify } from "@imhogen/engine/notifications/notifications"
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm"

import { plans } from "@/db/plans"
import { closingPayments, workspaceLog } from "@/db/schema"
import { planAfterRefund } from "@/lib/plan-ending"
import { planPath } from "@/lib/plan-page"
import { passName, passOf } from "@/lib/plan-passes"
import { dayOf } from "@/lib/project-calendar"
import {
  broughtIn,
  givenBack,
  isOnItsWay,
  refundMessages,
  type RefundFields,
} from "@/lib/refunds"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { membersOf } from "@/server/plans/workspace-people"
import { requireFinance } from "@/server/vouchers/read-vouchers"
import { voucherNotFound } from "@/server/vouchers/voucher-errors"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

import { changeWorkspaceAsFinance, refuse } from "./in-finance"
import { reasonIn, saveRefund, sending } from "./make-refund"
import { lockCharges } from "./refund-rows"
import { sendRefunds } from "./send-refunds"

async function workspaceOfPayment(
  { database }: Pick<ActionContext, "database">,
  paymentId: string
): Promise<string> {
  const [payment] = isUuid(paymentId)
    ? await database
        .select({ workspaceId: closingPayments.workspaceId })
        .from(closingPayments)
        .where(eq(closingPayments.id, paymentId))
    : []

  if (!payment?.workspaceId) {
    throw voucherNotFound()
  }

  return payment.workspaceId
}

// Gives back everything the newest settled plan purchase of a workspace brought in and
// that was not refunded before, one refund per charge, ends the purchase, and puts the
// workspace back on its earlier plan and last day. Only finance staff who are not members
// of the workspace may do this. Locks the workspace, then the charges, then calls the
// provider outside the transaction.
export async function refundPlan({
  ctx,
  input: { paymentId, ...input },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: RefundFields & { paymentId: string }
  provider?: PaymentProvider
  now?: Date
}): Promise<void> {
  await requireFinance(ctx.database, ctx.actor)

  const workspaceId = await workspaceOfPayment(ctx, paymentId)

  const { workspace, refundIds } = await changeWorkspaceAsFinance(
    { ctx, workspaceId, paymentId },
    async ({ transaction, actor, workspace, payment }) => {
      const reason = reasonIn(input)

      sending(provider)

      if (payment.endedAt) {
        throw refuse(
          payment.takenBackBy
            ? refundMessages.already
            : refundMessages.planNotPaid
        )
      }

      if (!payment.settledAt) {
        throw refuse(refundMessages.planNotPaid)
      }

      const [newestSettled] = await transaction
        .select({ id: closingPayments.id })
        .from(closingPayments)
        .where(
          and(
            eq(closingPayments.workspaceId, workspaceId),
            isNotNull(closingPayments.settledAt),
            isNull(closingPayments.endedAt)
          )
        )
        .orderBy(desc(closingPayments.settledAt), desc(closingPayments.id))
        .limit(1)

      if (newestSettled?.id !== payment.id) {
        throw refuse(refundMessages.laterFirst)
      }

      const charges = await lockCharges(transaction, paymentId)

      if (charges.some(({ refunds }) => isOnItsWay(refunds))) {
        throw refuse(refundMessages.stillOnItsWay)
      }

      const refundIds: string[] = []

      for (const charge of charges) {
        const amount = broughtIn(charge) - givenBack(charge.refunds)

        if (amount > 0) {
          refundIds.push(
            await saveRefund(transaction, {
              charge,
              amount,
              reason,
              owner: { workspaceId },
              actor,
              now,
              logWorkspace: false,
            })
          )
        }
      }

      await transaction
        .update(closingPayments)
        .set({ endedAt: now, takenBackBy: actor })
        .where(eq(closingPayments.id, payment.id))

      const planBefore = payment.planBefore!
      const endsOnBefore = payment.planEndsOnBefore

      await setWorkspacePlan({
        ctx: { database: transaction, actor },
        input: {
          workspaceId,
          plan: planBefore,
          endsOn: endsOnBefore,
        },
      })

      await transaction.insert(workspaceLog).values({
        workspaceId,
        actorId: actor,
        action: "plan_refunded",
        oldValue: {
          purchase: passName(passOf(payment.bought)),
          plan: payment.planAfter,
          endsOn: payment.planEndsOnAfter,
        },
        newValue: {
          plan: planBefore,
          endsOn: endsOnBefore,
          reason,
        },
        createdAt: now,
      })

      const after = planAfterRefund(dayOf(now), {
        plan: planBefore,
        endsOn: endsOnBefore,
      })

      const nowText =
        after.plan === "academy_free"
          ? "The workspace is on Academy Free."
          : after.endsOn
            ? `The workspace is back on ${plans[after.plan].name} until ${shownDay(after.endsOn)}.`
            : `The workspace is back on ${plans[after.plan].name}.`

      await notify(transaction, {
        personIds: await membersOf(transaction, workspaceId),
        kind: "plan_refunded",
        title: `${plans[passOf(payment.bought).plan].name} for ${workspace.name} was refunded`,
        text: nowText,
        path: planPath(workspaceId),
      })

      return { workspace, refundIds }
    }
  )

  await sendRefunds(ctx, {
    provider: sending(provider),
    target: { kind: "workspace", workspace },
    refundIds,
    isWhole: true,
    now,
  })
}
