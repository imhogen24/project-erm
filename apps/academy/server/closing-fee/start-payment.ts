import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"

import { closingPayments } from "@/db/schema"
import { closingFeeMessages, feeOf, pesewasText } from "@/lib/closing-payment"
import { changeProject } from "@/server/projects/with-project"

import { assertOwed } from "./assert-owed"
import { mayStillPay, paymentOf } from "./payment-rows"

const BOUGHT = "project"

// Starts the payment of a project's closing fee, on the price of today. Only the leader,
// on a project that owes it. Once started it changes nothing.
export async function startPayment({
  ctx,
  input: { projectId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}): Promise<void> {
  await changeProject(
    { ctx, projectId, leaderOnly: true, allows: mayStillPay },
    async ({ transaction, actor, project }) => {
      await assertOwed(transaction, project)

      const payment = await paymentOf(transaction, projectId)

      if (payment?.settledAt) {
        throw new EngineError("INVALID_STATE", closingFeeMessages.paidAlready)
      }

      if (payment) {
        return
      }

      const amount = feeOf(BOUGHT)

      await transaction.insert(closingPayments).values({
        projectId,
        bought: BOUGHT,
        amount,
        startedBy: actor,
        startedAt: now,
      })
      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated", at: now },
        [
          {
            field: "closing_payment",
            oldValue: null,
            newValue: `started, ${pesewasText(amount)}`,
          },
        ]
      )
    }
  )
}
