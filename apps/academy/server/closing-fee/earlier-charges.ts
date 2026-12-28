import type { Database } from "@imhogen/engine/db"
import { EngineError } from "@imhogen/engine/errors"
import { and, eq } from "drizzle-orm"

import { closingCharges, closingPayments } from "@/db/schema"
import type { PaymentProvider } from "@/server/payments/provider"
import { PaymentProviderError } from "@/server/payments/provider-error"

import { belongsTo, type PaymentOwner } from "./payment-owner"
import { unfinished } from "./payment-rows"
import { recordCharge } from "./record-charge"

// Records what was paid on earlier pages of this project or workspace, so nobody pays
// twice and no money is overlooked. `refusal` is what people read while the provider does not answer.
// Never inside a transaction: it calls the provider.
export async function recordEarlier(
  {
    database,
    provider,
    now,
  }: { database: Database; provider: PaymentProvider; now: Date },
  { owner, refusal }: { owner: PaymentOwner; refusal: string }
): Promise<void> {
  const earlier = await database
    .select({ reference: closingCharges.reference })
    .from(closingCharges)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingCharges.paymentId)
    )
    .where(and(belongsTo(owner), unfinished))

  try {
    await Promise.all(
      earlier.map(({ reference }) =>
        recordCharge({ database, provider, now }, reference)
      )
    )
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      throw new EngineError("INVALID_STATE", refusal)
    }

    throw error
  }
}
