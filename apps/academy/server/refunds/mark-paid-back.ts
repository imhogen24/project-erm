import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import { closingRefunds, workspaceLog } from "@/db/schema"
import { moneyText } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"
import {
  handPaymentNames,
  paidBackFields,
  type PaidBackFields,
} from "@/lib/refunds"
import { requireFinance } from "@/server/vouchers/read-vouchers"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeOwnerAsFinance } from "./in-finance"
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

  await changeOwnerAsFinance(
    { ctx, ...place },
    async ({ transaction, actor, owner }) => {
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

      const summary = `${moneyText(failed.amount, charge.currency)} of ${charge.reference} paid back by hand, ${handPaymentNames[how]}, ${reference}`

      if ("projectId" in owner) {
        await writeAudit(
          transaction,
          {
            recordId: null,
            projectId: owner.projectId,
            actor,
            action: "updated",
            reason: failed.reason,
            at: now,
          },
          [
            {
              field: "closing_refund",
              oldValue: "failed",
              newValue: summary,
            },
          ]
        )
      } else {
        await transaction.insert(workspaceLog).values({
          workspaceId: owner.workspaceId,
          actorId: actor,
          action: "plan_refunded",
          oldValue: "failed",
          newValue: { summary, reason: failed.reason },
          createdAt: now,
        })
      }
    }
  )
}
