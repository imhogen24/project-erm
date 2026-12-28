import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import {
  closingCharges,
  closingPayments,
  closingShareAsks,
  workspaces,
} from "@/db/schema"
import type { PlanPurchase } from "@/db/closing-lists"
import { CURRENCY } from "@/lib/closing-payment"
import { dividedBetween } from "@/lib/closing-shares"
import { passOf, priceOfPass } from "@/lib/plan-passes"
import { lockWorkspace } from "@/server/closing-fee/payment-owner"

const DAY_MS = 24 * 60 * 60 * 1000

// The purchase of a plan that a sample's workspace splits, with the shares of `payers`
// paid, one each day. The others were asked and reminded, so the hourly job sends nothing.
// It calls no payment provider and sends no email. A workspace that has a payment already
// keeps it, so a second run changes nothing.
export async function seedPlanPurchase(
  database: Database,
  {
    workspace: name,
    bought,
    startedAt,
    remindedAt,
    payers,
    others,
  }: {
    workspace: string
    bought: PlanPurchase
    startedAt: Date
    remindedAt: Date
    // Its owner first.
    payers: [string, ...string[]]
    others: string[]
  }
): Promise<void> {
  await database.transaction(async (transaction) => {
    const [owned] = await transaction
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.name, name))
      .limit(1)

    if (!owned) {
      return
    }

    const { id: workspaceId } = await lockWorkspace(transaction, owned.id)

    const existing = await transaction
      .select({ id: closingPayments.id })
      .from(closingPayments)
      .where(eq(closingPayments.workspaceId, workspaceId))
      .limit(1)

    if (existing.length > 0) {
      return
    }

    const amount = priceOfPass(passOf(bought))

    const [payment] = await transaction
      .insert(closingPayments)
      .values({
        workspaceId,
        bought,
        amount,
        isSplit: true,
        startedBy: payers[0],
        startedAt,
      })
      .returning({ id: closingPayments.id })

    const paymentId = payment!.id
    const shares = dividedBetween(amount, payers.length + others.length)

    await transaction.insert(closingShareAsks).values([
      ...payers.map((personId) => ({
        paymentId,
        personId,
        askedAt: startedAt,
      })),
      ...others.map((personId) => ({
        paymentId,
        personId,
        askedAt: startedAt,
        remindedAt,
      })),
    ])
    await transaction.insert(closingCharges).values(
      payers.map((personId, place) => {
        const paidAt = new Date(startedAt.getTime() + (place + 1) * DAY_MS)
        const share = shares[place]!

        return {
          paymentId,
          personId,
          amount: share,
          reference: `sample-plan-${workspaceId}-${place + 1}`,
          state: "paid" as const,
          counted: share,
          tooMuch: 0,
          currency: CURRENCY,
          method: "mobile_money" as const,
          createdAt: paidAt,
          paidAt,
          recordedAt: paidAt,
        }
      })
    )
  })
}
