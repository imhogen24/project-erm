import type { Transaction } from "@imhogen/engine/audit"

import type { PlanPurchase } from "@/db/closing-lists"
import { workspaceLog, type ClosingPayment, type Workspace } from "@/db/schema"
import {
  lengthOf,
  paidPlanFrom,
  planChoice,
  planMessages,
  type PlanChoice,
} from "@/lib/plan-page"
import { passName, passOf, priceOfPass, purchaseOf } from "@/lib/plan-passes"
import type { PlanPayment } from "@/server/closing-fee/payment-owner"
import { choiceText } from "@/server/closing-fee/payment-rows"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { refuse } from "./change-workspace"
import { offerNow } from "./may-buy"
import { studentsIn } from "./workspace-people"

export type Buying = {
  workspaceId: string
  // Any text the browser sends. What cannot be bought is refused.
  plan: string
  choice: PlanChoice
}

// What is bought, how it is paid and today's price, checked with the workspace held. The
// price is never taken from the browser: anything else that was sent is dropped. Someone
// who is the only student splits nothing.
export async function checkedPurchase(
  transaction: Transaction,
  workspace: Workspace,
  { plan, choice }: Pick<Buying, "plan" | "choice">,
  now: Date
): Promise<{ bought: PlanPurchase; amount: number; isSplit: boolean }> {
  const parsed = planChoice.safeParse(choice)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const paidPlan = paidPlanFrom(plan)

  if (!paidPlan || !offerNow(workspace, paidPlan, now)) {
    throw refuse(planMessages.cannotBuy)
  }

  const pass = { plan: paidPlan, weeks: lengthOf(parsed.data.weeks) }

  return {
    bought: purchaseOf(pass),
    amount: priceOfPass(pass),
    isSplit:
      parsed.data.how === "split" &&
      (await studentsIn(transaction, workspace.id)).length > 1,
  }
}

// "Capstone Pro, 16 weeks, GHS 400, split", as the workspace's log keeps it.
const purchaseText = (
  payment: Pick<PlanPayment, "bought"> &
    Pick<ClosingPayment, "amount" | "isSplit">
) => `${passName(passOf(payment.bought))}, ${choiceText(payment)}`

export async function logPurchase(
  transaction: Transaction,
  {
    workspaceId,
    actor,
    before,
    after,
    now,
  }: {
    workspaceId: string
    actor: string
    // Left out for one that was just started.
    before?: PlanPayment
    after: PlanPayment
    now: Date
  }
): Promise<void> {
  await transaction.insert(workspaceLog).values({
    workspaceId,
    actorId: actor,
    action: before ? "purchase_changed" : "purchase_started",
    oldValue: before && purchaseText(before),
    newValue: purchaseText(after),
    createdAt: now,
  })
}
