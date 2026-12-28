import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { eq } from "drizzle-orm"

import { closingPayments } from "@/db/schema"
import type { ClosingChoice } from "@/lib/closing-choice"
import { closingFeeMessages, feeOf } from "@/lib/closing-payment"
import { sendQueued } from "@/server/email/queued-email"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { notTheLeader, projectNotFound } from "@/server/projects/project-errors"
import { changeProject, openProject } from "@/server/projects/with-project"

import { askForShares, withdrawAsks } from "./ask-shares"
import { assertOwed } from "./assert-owed"
import { checkedChoice } from "./closing-questions"
import { recordEarlier } from "./earlier-charges"
import { choiceText, countedFor, mayStillPay, paymentOf } from "./payment-rows"
import { closingFeeWords } from "./share-words"

const refuse = (message: string) => new EngineError("INVALID_STATE", message)

// Changes what a started payment buys and how the team pays it, on the price of today.
// Only the leader, and only until money has counted, so the provider is asked first about
// charges that are not finished. It stays the same payment: money that is on its way
// counts towards it. A fee that is split is asked for afresh.
export async function changePayment({
  ctx,
  input: { projectId, choice },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; choice: ClosingChoice }
  provider?: PaymentProvider
  now?: Date
}): Promise<void> {
  const { database } = ctx
  const { isLeader } = await openProject({ ctx, input: { projectId } })

  if (!isLeader) {
    throw notTheLeader()
  }

  if (!provider) {
    throw projectNotFound()
  }

  await recordEarlier(
    { database, provider, now },
    { owner: { projectId }, refusal: closingFeeMessages.notChecked }
  )

  const emails = await changeProject(
    { ctx, projectId, leaderOnly: true, allows: mayStillPay },
    async ({ transaction, actor, project }) => {
      await assertOwed(transaction, project)

      const payment = await paymentOf(transaction, projectId)

      if (!payment) {
        throw refuse(closingFeeMessages.notStarted)
      }

      if ((await countedFor(transaction, payment.id)) > 0) {
        throw refuse(closingFeeMessages.partPaid)
      }

      const chosen = await checkedChoice(transaction, project, choice)

      if (
        chosen.bought === payment.bought &&
        chosen.isSplit === payment.isSplit
      ) {
        return []
      }

      const [changed] = await transaction
        .update(closingPayments)
        .set({ ...chosen, amount: feeOf(chosen.bought) })
        .where(eq(closingPayments.id, payment.id))
        .returning()

      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated", at: now },
        [
          {
            field: "closing_payment",
            oldValue: choiceText(payment),
            newValue: choiceText(changed!),
          },
        ]
      )
      await withdrawAsks(transaction, payment)

      return askForShares(transaction, {
        about: closingFeeWords(project),
        payment: changed!,
        actor,
        now,
      })
    }
  )

  await sendQueued(ctx, emails)
}
