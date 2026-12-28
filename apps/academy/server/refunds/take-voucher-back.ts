import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { voucherHistory, voucherUses, vouchers } from "@/db/schema"
import { refundMessages, type RefundFields } from "@/lib/refunds"
import { requireFinance } from "@/server/vouchers/read-vouchers"

import { changeAsFinance, refuse } from "./in-finance"
import { projectOfPayment, reasonIn } from "./make-refund"
import { takeFeeBack } from "./take-fee-back"

// Takes back the voucher that settled a fee, so its department can use the place for
// another team, also on a voucher that was stopped or ran out. The rest is as for a
// refund of the whole fee, but no money moves.
export async function takeVoucherBack({
  ctx,
  input: { paymentId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: RefundFields & { paymentId: string }
  now?: Date
}): Promise<void> {
  await requireFinance(ctx.database, ctx.actor)

  const projectId = await projectOfPayment(ctx, paymentId)

  await changeAsFinance(
    { ctx, projectId, paymentId },
    async ({ transaction, actor, project, payment }) => {
      const reason = reasonIn(input)

      if (payment.endedAt) {
        throw refuse(refundMessages.already)
      }

      const [use] = await transaction
        .select()
        .from(voucherUses)
        .where(eq(voucherUses.paymentId, paymentId))

      if (payment.settledHow !== "voucher" || !use) {
        throw refuse(refundMessages.notWithVoucher)
      }

      // After the project, as when it is used.
      await transaction
        .select({ id: vouchers.id })
        .from(vouchers)
        .where(eq(vouchers.id, use.voucherId))
        .for("update")
      await transaction
        .update(voucherUses)
        .set({ takenBackBy: actor, takenBackAt: now, takeBackReason: reason })
        .where(eq(voucherUses.id, use.id))
      await transaction.insert(voucherHistory).values({
        reason,
        projectId,
        voucherId: use.voucherId,
        actorId: actor,
        action: "taken_back",
        createdAt: now,
      })
      await takeFeeBack(transaction, { payment, project, actor, reason, now })
    }
  )
}
