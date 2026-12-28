import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm"

import {
  closingCharges,
  closingPayments,
  type ClosingPayment,
  type ProjectStatus,
} from "@/db/schema"
import { pesewasText } from "@/lib/closing-payment"

const HOUR_MS = 60 * 60 * 1000

// After this long nobody asks about a charge again, and an unfinished one has expired.
export const ASKED_FOR_MS = 72 * HOUR_MS

// The payment of a project that has not ended. It has at most one.
export async function paymentOf(
  database: Reader,
  projectId: string
): Promise<ClosingPayment | undefined> {
  const [payment] = await database
    .select()
    .from(closingPayments)
    .where(
      and(
        eq(closingPayments.projectId, projectId),
        isNull(closingPayments.endedAt)
      )
    )

  return payment
}

// What counts of a charge now, in SQL: money that was given back does not.
export const countsNow = sql<number>`${closingCharges.counted} - ${closingCharges.countedBack}`

// What has counted towards a payment so far, in pesewas.
export async function countedFor(
  database: Reader,
  paymentId: string
): Promise<number> {
  const [row] = await database
    .select({
      counted: sql<number>`coalesce(sum(${countsNow}), 0)::int`,
    })
    .from(closingCharges)
    .where(eq(closingCharges.paymentId, paymentId))

  return row?.counted ?? 0
}

// The charges that may still bring in money. A failed one is among them for a while: on
// the provider's page a person can try again under the same reference.
export const unfinished = (now: Date) =>
  or(
    inArray(closingCharges.state, ["open", "waiting"]),
    and(
      eq(closingCharges.state, "failed"),
      gt(closingCharges.createdAt, new Date(now.getTime() - ASKED_FOR_MS))
    )
  )

// A closing fee is owed by a project that is under way, or finished before it was asked
// for one. One that was closed early owes nothing any more.
export const mayStillPay = ({ status }: { status: ProjectStatus }) =>
  status === "active" || status === "completed"

// A payment in the log of the project, such as "GHS 320, split".
export const choiceText = ({
  amount,
  isSplit,
}: Pick<ClosingPayment, "amount" | "isSplit">) =>
  `${pesewasText(amount)}${isSplit ? ", split" : ""}`
