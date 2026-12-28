import { desc, eq, inArray } from "drizzle-orm"

import type { Database } from "@/db"
import { closingCharges, closingPayments, closingShareAsks } from "@/db/schema"
import { CURRENCY, feeOf } from "@/lib/closing-payment"
import { dividedBetween } from "@/lib/closing-shares"
import { lockProject } from "@/server/projects/with-project"

const DAY_MS = 24 * 60 * 60 * 1000

// The closing fee of a sample project that its team splits, with the shares of `payers`
// paid, one each day. The others were asked and reminded, so the hourly job sends nothing.
// It calls no payment provider and sends no email. A project that has a payment already
// keeps it, so a second run changes nothing.
export async function seedSplitFee(
  database: Database,
  {
    projectId,
    startedAt,
    remindedAt,
    payers,
    others,
    paidTwice,
  }: {
    projectId: string
    startedAt: Date
    remindedAt: Date
    // The leader first.
    payers: string[]
    others: string[]
    // Who paid a share once more. Its amount came back wrong, so none of it counts.
    paidTwice?: string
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

    const amount = feeOf("project")

    const [payment] = await transaction
      .insert(closingPayments)
      .values({
        projectId,
        bought: "project",
        amount,
        isSplit: true,
        startedBy: payers[0]!,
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
          reference: `sample-${projectId}-${place + 1}`,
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

  if (paidTwice) {
    await seedSecondShare(database, { projectId, personId: paidTwice })
  }
}

// The first share of a sample's fee, paid once more a day after the last one. The page
// had asked for all that was left, and its amount came back wrong, so none of it counts. A
// sample that was seeded before it had this gets it too.
async function seedSecondShare(
  database: Database,
  { projectId, personId }: { projectId: string; personId: string }
) {
  const shares = await database
    .select()
    .from(closingCharges)
    .where(
      inArray(closingCharges.reference, [
        `sample-${projectId}-1`,
        `sample-${projectId}-2`,
      ])
    )
    .orderBy(desc(closingCharges.createdAt))

  const [last] = shares

  if (!last) {
    return
  }

  const paidAt = new Date(last.createdAt.getTime() + DAY_MS)

  await database
    .insert(closingCharges)
    .values({
      personId,
      paidAt,
      paymentId: last.paymentId,
      amount: feeOf("project") - last.amount * shares.length,
      reference: `sample-${projectId}-twice`,
      state: "paid",
      counted: 0,
      tooMuch: last.amount,
      currency: CURRENCY,
      method: "mobile_money",
      createdAt: paidAt,
      recordedAt: paidAt,
    })
    .onConflictDoNothing({ target: closingCharges.reference })
}
