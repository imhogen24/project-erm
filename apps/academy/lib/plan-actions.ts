"use server"

import { z } from "zod"

import type { ChargeState } from "@/db/closing-lists"
import { payWhats, type PayWhat } from "@/lib/closing-choice"
import type { PlanChoice } from "@/lib/plan-page"
import { runChange, type SaveResult } from "@/lib/run-change"
import { requireSession } from "@/lib/session"
import { checkCharge } from "@/server/closing-fee/check-charge"
import { getDatabase } from "@/server/database"
import { cancelPurchase } from "@/server/plans/cancel-purchase"
import { changePurchase } from "@/server/plans/change-purchase"
import { payPurchase } from "@/server/plans/pay-purchase"
import { startPurchase } from "@/server/plans/start-purchase"

const payWhat = z.enum(payWhats)

const shownAmount = z.string().max(40)

// Each action checks on the server what the signed-in person may do. None takes a price:
// the server works it out, and only compares what the page showed.

export async function startPurchaseAction(
  workspaceId: string,
  plan: string,
  choice: PlanChoice
): Promise<SaveResult> {
  return runChange((ctx) =>
    startPurchase({ ctx, input: { workspaceId, plan, choice } })
  )
}

export async function changePurchaseAction(
  workspaceId: string,
  purchaseId: string,
  plan: string,
  choice: PlanChoice
): Promise<SaveResult> {
  return runChange((ctx) =>
    changePurchase({ ctx, input: { workspaceId, purchaseId, plan, choice } })
  )
}

export async function cancelPurchaseAction(
  workspaceId: string,
  purchaseId: string
): Promise<SaveResult> {
  return runChange((ctx) =>
    cancelPurchase({ ctx, input: { workspaceId, purchaseId } })
  )
}

// The path is the address of the payment page, which may be another company's.
export async function payPurchaseAction(
  workspaceId: string,
  purchaseId: string,
  what: PayWhat,
  shown: string
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { url } = await payPurchase({
      ctx,
      input: {
        workspaceId,
        purchaseId,
        what: payWhat.parse(what),
        shown: shownAmount.parse(shown),
      },
    })

    return { path: url }
  })
}

// Asked again and again by a page that waits for a payment.
export async function checkPlanChargeAction(
  workspaceId: string,
  reference: string
): Promise<ChargeState> {
  const session = await requireSession()

  return checkCharge({
    ctx: { database: getDatabase(), actor: session.user.id },
    input: { workspaceId, reference },
  })
}
