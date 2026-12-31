import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, inArray, isNull, sql } from "drizzle-orm"

import {
  closingCharges,
  closingPayments,
  type ClosingPayment,
  type ProjectStatus,
} from "@/db/schema"
import { pesewasText } from "@/lib/closing-payment"
import { PAYMENT_EXPIRES_AFTER_HOURS } from "@/lib/payment-expiry"

import { isOfProject, type ProjectPayment } from "./payment-owner"

const HOUR_MS = 60 * 60 * 1000

// After this long nobody asks about a charge again, and an unfinished one has expired.
export const ASKED_FOR_MS = PAYMENT_EXPIRES_AFTER_HOURS * HOUR_MS

// The payment of a project that has not ended. It has at most one.
export async function paymentOf(
  database: Reader,
  projectId: string
): Promise<ProjectPayment | undefined> {
  const [payment] = await database
    .select()
    .from(closingPayments)
    .where(
      and(
        eq(closingPayments.projectId, projectId),
        isNull(closingPayments.endedAt)
      )
    )

  return payment && isOfProject(payment) ? payment : undefined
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

// The charges that may still bring in money. A failed one is among them: on the
// provider's page a person can try again under the same reference. Each leaves them only
// by an answer, paid or expired, so none is given up without a last look (stateAfter in
// record-charge.ts).
export const unfinished = inArray(closingCharges.state, [
  "open",
  "waiting",
  "failed",
])

// A closing fee is owed by a project that is under way, or finished before it was asked
// for one. One that was closed early owes nothing any more.
export const mayStillPay = ({ status }: { status: ProjectStatus }) =>
  status === "active" || status === "completed"

// A payment in the log of its project or workspace, such as "GHS 320, split".
export const choiceText = ({
  amount,
  isSplit,
}: Pick<ClosingPayment, "amount" | "isSplit">) =>
  `${pesewasText(amount)}${isSplit ? ", split" : ""}`
