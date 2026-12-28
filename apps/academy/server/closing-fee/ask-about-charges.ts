import { and, asc, lt } from "drizzle-orm"

import type { Database } from "@imhogen/engine/db"
import { closingCharges } from "@/db/schema"
import type { PaymentProvider } from "@/server/payments/provider"
import { oneByOne } from "@/server/supervisors/one-by-one"

import { unfinished } from "./payment-rows"
import { recordCharge } from "./record-charge"

// By then the return address or the provider's message has usually told how it went.
const ASK_AFTER_MS = 15 * 60 * 1000

export type AskedAbout = {
  paid: number
  expired: number
  // The ids of the charges that failed. The next run asks about them again.
  failed: string[]
}

// Asks the provider about every charge that is older than 15 minutes and not finished.
// One that is 72 hours old is asked about a last time, and expires if nobody paid.
export async function askAboutCharges({
  database,
  provider,
  now = new Date(),
}: {
  database: Database
  // Undefined while payments cannot be taken.
  provider: PaymentProvider | undefined
  now?: Date
}): Promise<AskedAbout> {
  const counts = { paid: 0, expired: 0 }

  if (!provider) {
    return { ...counts, failed: [] }
  }

  const charges = await database
    .select({ id: closingCharges.id, reference: closingCharges.reference })
    .from(closingCharges)
    .where(
      and(
        unfinished(now),
        lt(closingCharges.createdAt, new Date(now.getTime() - ASK_AFTER_MS))
      )
    )
    .orderBy(asc(closingCharges.createdAt), asc(closingCharges.id))

  const failed = await oneByOne(
    "Closing charge",
    charges,
    async ({ reference }) => {
      const state = await recordCharge({ database, provider, now }, reference)

      if (state === "paid" || state === "expired") {
        counts[state] += 1
      }
    }
  )

  return { ...counts, failed }
}
