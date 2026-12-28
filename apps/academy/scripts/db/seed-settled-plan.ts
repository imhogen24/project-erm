import { systemActor } from "@imhogen/engine/system"
import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import type { PlanPurchase } from "@/db/closing-lists"
import { closingCharges, closingPayments, workspaces } from "@/db/schema"
import { CURRENCY } from "@/lib/closing-payment"
import { passOf, priceOfPass } from "@/lib/plan-passes"
import { dayOf, plus } from "@/lib/project-calendar"
import { lockWorkspace } from "@/server/closing-fee/payment-owner"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

// Seeds a settled plan purchase paid in full by one person, with its last day `endsInDays`
// after the day of seeding. Sends no email, calls no payment provider, and changes nothing
// when run a second time (keeping the original last day).
export async function seedSettledPlan(
  database: Database,
  {
    workspace: name,
    bought,
    payerId,
    endsInDays,
    now = new Date(),
  }: {
    workspace: string
    bought: PlanPurchase
    payerId: string
    endsInDays: number
    now?: Date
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

    const pass = passOf(bought)
    const amount = priceOfPass(pass)
    const endsOn = plus(dayOf(now), endsInDays)
    const startedDay = plus(endsOn, -(pass.weeks * 7 - 1))
    const paidAt = new Date(`${startedDay}T10:00:00Z`)

    const [payment] = await transaction
      .insert(closingPayments)
      .values({
        workspaceId,
        bought,
        amount,
        isSplit: false,
        startedBy: payerId,
        startedAt: paidAt,
        settledHow: "paid",
        settledAt: paidAt,
        planBefore: "academy_free",
        planEndsOnBefore: null,
        planAfter: pass.plan,
        planEndsOnAfter: endsOn,
      })
      .returning({ id: closingPayments.id })

    await transaction.insert(closingCharges).values({
      paymentId: payment!.id,
      personId: payerId,
      amount,
      reference: `sample-plan-settled-${workspaceId}`,
      state: "paid",
      counted: amount,
      tooMuch: 0,
      currency: CURRENCY,
      method: "mobile_money",
      createdAt: paidAt,
      paidAt,
      recordedAt: paidAt,
    })

    await setWorkspacePlan({
      ctx: { database: transaction, actor: systemActor },
      input: { workspaceId, plan: pass.plan, endsOn },
    })
  })
}
