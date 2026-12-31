import { createHmac } from "node:crypto"

import type { Transaction } from "@imhogen/engine/audit"
import { and, inArray, like, lt, or, sql } from "drizzle-orm"

import { rateLimits } from "@/db/schema"

// How often visitors who are not signed in may do something, by their network address, in the
// table of the limits of signing in (server/auth/auth.ts). Many students share the address of
// a campus, so it is wide.
export const MOST_ANSWERS = 30

const WINDOW_MS = 10 * 60 * 1000

const DAY_MS = 24 * 60 * 60 * 1000

// The keys of the sign-in library begin with an address, never with this.
const OURS = "page-rating:"

export const dayInUtc = (now: Date) => now.toISOString().slice(0, 10)

// Never the address itself: a code made from it, the day and a secret. Another day gives the
// same address another code.
const keyOf = (address: string, now: Date, secret: string) =>
  OURS +
  createHmac("sha256", secret)
    .update(`${OURS}${dayInUtc(now)}:${address}`)
    .digest("hex")

// Counts one more for this address, or says no and counts nothing. The first answer starts
// ten minutes, and the first after them starts the next ten.
export async function mayAnswer(
  transaction: Transaction,
  { address, secret, now }: { address: string; secret: string; now: Date }
): Promise<boolean> {
  const at = now.getTime()
  const isOver = lt(rateLimits.lastRequest, at - WINDOW_MS + 1)

  const [counted] = await transaction
    .insert(rateLimits)
    .values({ key: keyOf(address, now, secret), count: 1, lastRequest: at })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${isOver} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${isOver} THEN ${at} ELSE ${rateLimits.lastRequest} END`,
      },
      setWhere: or(isOver, lt(rateLimits.count, MOST_ANSWERS)),
    })
    .returning({ count: rateLimits.count })

  if (!counted) {
    return false
  }

  if (counted.count === 1) {
    // Rows that somebody else is deleting are left to them.
    await transaction.delete(rateLimits).where(
      inArray(
        rateLimits.id,
        transaction
          .select({ id: rateLimits.id })
          .from(rateLimits)
          .where(
            and(
              like(rateLimits.key, `${OURS}%`),
              lt(rateLimits.lastRequest, at - DAY_MS)
            )
          )
          .for("update", { skipLocked: true })
      )
    )
  }

  return true
}
