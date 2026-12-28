import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { closingRefunds } from "@/db/schema"
import { moneyText } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"
import {
  handPaymentNames,
  paidBackFields,
  type PaidBackFields,
} from "@/lib/refunds"
import { requireFinance } from "@/server/vouchers/read-vouchers"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeAsFinance } from "./in-finance"
import { lockFailed, placeOfRefund } from "./make-refund"

// Notes that finance staff paid the money of a failed refund back outside Academy.
export async function markPaidBack({
  ctx,
  input: { refundId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: PaidBackFields & { refundId: string }
  now?: Date
}): Promise<void> {
  await requireFinance(ctx.database, ctx.actor)

  const place = await placeOfRefund(ctx, refundId)

  await changeAsFinance(
    { ctx, ...place },
    async ({ transaction, actor, project }) => {
      const parsed = paidBackFields(() => dayOf(now)).safeParse(input)

      if (!parsed.success) {
        throw invalidInput(parsed.error)
      }

      const { how, reference, paidOn } = parsed.data
      const { charge, failed } = await lockFailed(transaction, refundId)

      await transaction
        .update(closingRefunds)
        .set({
          state: "by_hand",
          finishedAt: now,
          handHow: how,
          handReference: reference,
          handPaidOn: paidOn,
          handBy: actor,
        })
        .where(eq(closingRefunds.id, refundId))
      await writeAudit(
        transaction,
        {
          recordId: null,
          projectId: project.id,
          actor,
          action: "updated",
          reason: failed.reason,
          at: now,
        },
        [
          {
            field: "closing_refund",
            oldValue: "failed",
            newValue: `${moneyText(failed.amount, charge.currency)} of ${charge.reference} paid back by hand, ${handPaymentNames[how]}, ${reference}`,
          },
        ]
      )
    }
  )
}
