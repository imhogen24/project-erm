import type { ActionContext } from "@imhogen/engine/context"
import { and, eq } from "drizzle-orm"

import {
  closingCharges,
  closingPayments,
  projects,
  workspaces,
} from "@/db/schema"
import { CURRENCY, type PracticeResult } from "@/lib/closing-payment"
import { paymentMode } from "@/server/payments/payment-mode"
import { answerPractice } from "@/server/payments/practice"
import { projectNotFound } from "@/server/projects/project-errors"

import { ownerOf, returnPathOf } from "./payment-owner"

// The charge a practice page is about: only where payments are practised, and only for
// the person who pressed Pay. For anyone else, and on the live app, there is no page.
export async function readPractice({
  ctx: { database, actor },
  input: { reference },
}: {
  ctx: Pick<ActionContext, "database" | "actor">
  input: { reference: string }
}) {
  const [charge] =
    paymentMode().kind === "practice"
      ? await database
          .select({
            amount: closingCharges.amount,
            projectId: closingPayments.projectId,
            projectName: projects.name,
            workspaceId: closingPayments.workspaceId,
            workspaceName: workspaces.name,
          })
          .from(closingCharges)
          .innerJoin(
            closingPayments,
            eq(closingPayments.id, closingCharges.paymentId)
          )
          .leftJoin(projects, eq(projects.id, closingPayments.projectId))
          .leftJoin(workspaces, eq(workspaces.id, closingPayments.workspaceId))
          .where(
            and(
              eq(closingCharges.reference, reference),
              eq(closingCharges.personId, actor)
            )
          )
      : []

  if (!charge) {
    throw projectNotFound()
  }

  return charge
}

// What a button of the practice page does: from now on the practice provider gives this
// answer about the reference, and the person goes back where Paystack would send them. It
// records nothing itself, as Paystack's page would not.
export async function practise({
  ctx,
  input: { reference, result },
  now = new Date(),
}: {
  ctx: Pick<ActionContext, "database" | "actor">
  input: { reference: string; result: PracticeResult }
  now?: Date
}): Promise<{ path: string }> {
  const { amount, ...owned } = await readPractice({
    ctx,
    input: { reference },
  })

  answerPractice(
    reference,
    result === "pay"
      ? {
          state: "paid",
          amount,
          currency: CURRENCY,
          method: "mobile_money",
          paidAt: now,
        }
      : result === "fail"
        ? { state: "failed", errorCode: "Declined" }
        : { state: "waiting" }
  )

  return { path: returnPathOf(ownerOf(owned), reference) }
}
