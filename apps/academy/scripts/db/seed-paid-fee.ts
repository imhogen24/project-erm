import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import type { ClosingPurchase } from "@/db/closing-lists"
import { closingCharges, closingPayments, projects } from "@/db/schema"
import { CURRENCY, feeOf } from "@/lib/closing-payment"
import { settleFee } from "@/server/closing-fee/settle-fee"
import { lockProject } from "@/server/projects/with-project"

// The closing fee of a sample project, paid by one person at once. It calls no payment
// provider. A project that has a payment already keeps it, so a second run changes
// nothing.
export async function seedPaidFee(
  database: Database,
  {
    projectId,
    payer,
    paidAt,
    bought = "project",
  }: {
    projectId: string
    payer: string
    paidAt: Date
    bought?: ClosingPurchase
  }
): Promise<void> {
  await database.transaction(async (transaction) => {
    await lockProject(transaction, projectId)

    const existing = await transaction
      .select({ id: closingPayments.id })
      .from(closingPayments)
      .where(eq(closingPayments.projectId, projectId))
      .limit(1)

    if (existing.length > 0) {
      return
    }

    const [project] = await transaction
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId))

    const amount = feeOf(bought)

    const [payment] = await transaction
      .insert(closingPayments)
      .values({
        projectId,
        bought,
        amount,
        startedBy: payer,
        startedAt: paidAt,
      })
      .returning({ id: closingPayments.id })

    await transaction.insert(closingCharges).values({
      paymentId: payment!.id,
      personId: payer,
      amount,
      reference: `sample-${projectId}`,
      state: "paid",
      counted: amount,
      tooMuch: 0,
      currency: CURRENCY,
      method: "mobile_money",
      createdAt: paidAt,
      paidAt,
      recordedAt: paidAt,
    })
    await settleFee(transaction, {
      paymentId: payment!.id,
      how: "paid",
      project: project!,
      actor: payer,
      now: paidAt,
    })
  })
}
