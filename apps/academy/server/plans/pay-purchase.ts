import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"

import type { Workspace } from "@/db/schema"
import type { PayWhat } from "@/lib/closing-choice"
import { closingFeeMessages, leftOf, pesewasText } from "@/lib/closing-payment"
import { planMessages } from "@/lib/plan-page"
import { passOf } from "@/lib/plan-passes"
import { recordEarlier } from "@/server/closing-fee/earlier-charges"
import { openPage, saveCharge } from "@/server/closing-fee/open-page"
import { countedFor } from "@/server/closing-fee/payment-rows"
import { sharesFor } from "@/server/closing-fee/read-shares"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { withWorkspace } from "@/server/workspaces/with-workspace"

import { changeWorkspace, refuse } from "./change-workspace"
import { offerNow } from "./may-buy"
import { openPayable } from "./purchase-rows"

// What this person pays of a started purchase: their share, or all that is left.
async function amountOf(
  database: Reader,
  {
    workspace,
    purchaseId,
    actor,
    what,
    now,
  }: {
    workspace: Workspace
    purchaseId: string
    actor: string
    what: PayWhat
    now: Date
  }
): Promise<number> {
  const payment = await openPayable(database, {
    workspaceId: workspace.id,
    purchaseId,
  })

  if (!offerNow(workspace, passOf(payment.bought).plan, now)) {
    throw refuse(planMessages.cannotBuy)
  }

  if (what === "left") {
    return leftOf({
      amount: payment.amount,
      counted: await countedFor(database, payment.id),
    })
  }

  const { rows } = await sharesFor(database, payment)
  const own = rows.find(({ person }) => person.id === actor)

  if (!own || own.share === 0) {
    throw refuse(closingFeeMessages.noShare)
  }

  return own.share
}

// Opens a payment page for the person's share of a plan, or for all that is left of it,
// and gives its address. Any member of the workspace, once a purchase was started. As for
// the closing fee (server/closing-fee/pay-fee.ts), the amount is worked out here, before
// and after asking about earlier charges, and nothing is paid when it changed meanwhile.
export async function payPurchase({
  ctx,
  input: { workspaceId, purchaseId, what = "left", shown },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  // `shown` is the amount the person read on the button. It is only compared, and never
  // what is paid.
  input: {
    workspaceId: string
    purchaseId: string
    what?: PayWhat
    shown?: string
  }
  provider?: PaymentProvider
  now?: Date
}): Promise<{ url: string }> {
  const { database, actor } = ctx
  const { workspace } = await withWorkspace({ ctx, input: { workspaceId } })

  if (!provider) {
    throw refuse(planMessages.cannotBuy)
  }

  const paying = { purchaseId, actor, what, now }
  const before = await amountOf(database, { ...paying, workspace })

  if (shown !== undefined && shown !== pesewasText(before)) {
    throw refuse(closingFeeMessages.amountChanged)
  }

  await recordEarlier(
    { database, provider, now },
    { owner: { workspaceId }, refusal: closingFeeMessages.notOpened }
  )

  const charge = await changeWorkspace(
    { ctx, workspaceId },
    async ({ transaction, workspace: held }) => {
      const amount = await amountOf(transaction, { ...paying, workspace: held })

      if (amount !== before) {
        throw refuse(closingFeeMessages.amountChanged)
      }

      return saveCharge(transaction, {
        paymentId: purchaseId,
        personId: actor,
        amount,
        now,
      })
    }
  )

  return openPage({ database, provider }, { workspaceId }, charge)
}
