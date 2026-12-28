import type { Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray } from "drizzle-orm"

import {
  closingCharges,
  closingPayments,
  closingRefunds,
  type ClosingCharge,
  type ClosingRefund,
} from "@/db/schema"
import type { ChargeMoney } from "@/lib/refunds"

export type ChargeWithRefunds = ClosingCharge &
  ChargeMoney & { currency: string; paidAt: Date; refunds: ClosingRefund[] }

// Charges that brought in money, each with its refunds, the oldest first. A paid charge
// has every one of these columns (closing_charges_paid).
export async function withRefunds(
  database: Reader,
  charges: readonly ClosingCharge[]
): Promise<ChargeWithRefunds[]> {
  const refunds =
    charges.length === 0
      ? []
      : await database
          .select()
          .from(closingRefunds)
          .where(
            inArray(
              closingRefunds.chargeId,
              charges.map(({ id }) => id)
            )
          )
          .orderBy(asc(closingRefunds.createdAt), asc(closingRefunds.id))

  return charges.map((charge) => ({
    ...charge,
    counted: charge.counted!,
    tooMuch: charge.tooMuch!,
    currency: charge.currency!,
    paidAt: charge.paidAt!,
    refunds: refunds.filter(({ chargeId }) => chargeId === charge.id),
  }))
}

// The charges of a payment that brought in money, held until the change is saved. The
// caller holds the project.
export async function lockCharges(
  transaction: Transaction,
  paymentId: string
): Promise<ChargeWithRefunds[]> {
  return withRefunds(
    transaction,
    await transaction
      .select()
      .from(closingCharges)
      .where(
        and(
          eq(closingCharges.paymentId, paymentId),
          eq(closingCharges.state, "paid")
        )
      )
      .orderBy(asc(closingCharges.id))
      .for("update")
  )
}

// One of them.
export async function lockCharge(
  transaction: Transaction,
  chargeId: string
): Promise<ChargeWithRefunds | undefined> {
  const [charge] = await withRefunds(
    transaction,
    await transaction
      .select()
      .from(closingCharges)
      .where(
        and(eq(closingCharges.id, chargeId), eq(closingCharges.state, "paid"))
      )
      .for("update")
  )

  return charge
}

import {
  ownerOf,
  type PaymentOwner,
} from "@/server/closing-fee/payment-owner"

// The owner (project or workspace) and the payment a charge belongs to. Neither ever
// changes, so it can be read before the locks.
export async function placeOfCharge(
  database: Reader,
  chargeId: string
): Promise<{ paymentId: string; owner: PaymentOwner } | undefined> {
  const [place] = await database
    .select({
      paymentId: closingPayments.id,
      projectId: closingPayments.projectId,
      workspaceId: closingPayments.workspaceId,
    })
    .from(closingCharges)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingCharges.paymentId)
    )
    .where(eq(closingCharges.id, chargeId))

  return place
    ? { paymentId: place.paymentId, owner: ownerOf(place) }
    : undefined
}
