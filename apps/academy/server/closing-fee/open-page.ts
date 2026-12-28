import type { Transaction } from "@imhogen/engine/audit"
import type { Database } from "@imhogen/engine/db"
import { EngineError } from "@imhogen/engine/errors"
import { and, eq, ne } from "drizzle-orm"
import { randomBytes } from "node:crypto"

import { closingCharges, people } from "@/db/schema"
import { closingFeeMessages, CURRENCY } from "@/lib/closing-payment"
import { linkTo } from "@/server/email/queued-email"
import type { PaymentProvider } from "@/server/payments/provider"
import { PaymentProviderError } from "@/server/payments/provider-error"

import { returnPathOf, type PaymentOwner } from "./payment-owner"

type Charge = { reference: string; amount: number; email: string }

// Saves one try to pay before its page opens, so no money arrives unknown. The caller
// holds whoever the payment belongs to, and has worked out the amount.
export async function saveCharge(
  transaction: Transaction,
  {
    paymentId,
    personId,
    amount,
    now,
  }: { paymentId: string; personId: string; amount: number; now: Date }
): Promise<Charge> {
  const reference = `acf-${randomBytes(16).toString("hex")}`

  const [person] = await transaction
    .select({ email: people.email })
    .from(people)
    .where(eq(people.id, personId))

  await transaction.insert(closingCharges).values({
    paymentId,
    personId,
    amount,
    reference,
    createdAt: now,
  })

  return { reference, amount, email: person!.email }
}

// Opens the payment page of a saved charge, and gives its address. Never inside a
// transaction: it calls the provider. A page that does not open is noted on the charge.
export async function openPage(
  { database, provider }: { database: Database; provider: PaymentProvider },
  owner: PaymentOwner,
  { reference, amount, email }: Charge
): Promise<{ url: string }> {
  try {
    return await provider.openPage({
      email,
      amount,
      currency: CURRENCY,
      reference,
      returnTo: linkTo(returnPathOf(owner, reference)),
    })
  } catch (error) {
    const errorCode =
      error instanceof PaymentProviderError ? error.code : "unknown_error"

    await database
      .update(closingCharges)
      .set({ state: "failed", errorCode })
      .where(
        and(
          eq(closingCharges.reference, reference),
          ne(closingCharges.state, "paid")
        )
      )
    console.error(`No payment page opened: ${errorCode}`)

    throw new EngineError("INVALID_STATE", closingFeeMessages.notOpened)
  }
}
