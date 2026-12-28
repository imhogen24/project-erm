import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"

import { closingPayments } from "@/db/schema"
import type { ClosingChoice } from "@/lib/closing-choice"
import { closingFeeMessages, feeOf } from "@/lib/closing-payment"
import { sendQueued } from "@/server/email/queued-email"
import { changeProject } from "@/server/projects/with-project"

import { askForShares } from "./ask-shares"
import { assertOwed } from "./assert-owed"
import { checkedChoice } from "./closing-questions"
import { choiceText, mayStillPay, paymentOf } from "./payment-rows"
import { closingFeeWords } from "./share-words"

const ALONE: ClosingChoice = { bought: "project", how: "one" }

// Starts the payment of a project's closing fee, on the price of today. Only the leader,
// on a project that owes it. Without a choice one person pays for this project alone.
// When the fee is split, every student is asked for their share. The same choice sent
// again changes nothing. Another one is refused: changePayment changes it.
export async function startPayment({
  ctx,
  input: { projectId, choice = ALONE },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; choice?: ClosingChoice }
  now?: Date
}): Promise<void> {
  const emails = await changeProject(
    { ctx, projectId, leaderOnly: true, allows: mayStillPay },
    async ({ transaction, actor, project }) => {
      await assertOwed(transaction, project)

      const started = await paymentOf(transaction, projectId)
      const chosen = await checkedChoice(transaction, project, choice)

      if (started) {
        if (
          started.bought === chosen.bought &&
          started.isSplit === chosen.isSplit
        ) {
          return []
        }

        throw new EngineError(
          "INVALID_STATE",
          closingFeeMessages.startedAlready
        )
      }

      const amount = feeOf(chosen.bought)

      const [payment] = await transaction
        .insert(closingPayments)
        .values({
          ...chosen,
          projectId,
          amount,
          startedBy: actor,
          startedAt: now,
        })
        .returning()

      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "updated", at: now },
        [
          {
            field: "closing_payment",
            oldValue: null,
            newValue: `started, ${choiceText(payment!)}`,
          },
        ]
      )

      return askForShares(transaction, {
        about: closingFeeWords(project),
        payment: payment!,
        actor,
        now,
      })
    }
  )

  await sendQueued(ctx, emails)
}
