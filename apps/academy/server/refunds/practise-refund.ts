import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"

import {
  closingCharges,
  closingPayments,
  closingRefunds,
  people,
  projects,
  workspaces,
} from "@/db/schema"
import type { PracticeRefundResult } from "@/lib/closing-payment"
import { paymentMode } from "@/server/payments/payment-mode"
import {
  answerPracticeRefund,
  practiceProvider,
} from "@/server/payments/practice"
import { requireFinance } from "@/server/vouchers/read-vouchers"
import { voucherNotFound } from "@/server/vouchers/voucher-errors"

import { recordRefundsOf } from "./record-refund"

// The refund a practice page is about: only where payments are practised, only for
// finance staff, and only while it is on its way. Anyone else gets no page.
export async function readPracticeRefund({
  ctx: { database, actor },
  input: { reference },
}: {
  ctx: ActionContext
  input: { reference: string }
}) {
  await requireFinance(database, actor)

  const [refund] =
    paymentMode().kind === "practice"
      ? await database
          .select({
            amount: closingRefunds.amount,
            state: closingRefunds.state,
            currency: closingCharges.currency,
            chargeReference: closingCharges.reference,
            payer: people.name,
            projectId: projects.id,
            projectName: projects.name,
            workspaceId: workspaces.id,
            workspaceName: workspaces.name,
          })
          .from(closingRefunds)
          .innerJoin(
            closingCharges,
            eq(closingCharges.id, closingRefunds.chargeId)
          )
          .innerJoin(people, eq(people.id, closingCharges.personId))
          .innerJoin(
            closingPayments,
            eq(closingPayments.id, closingCharges.paymentId)
          )
          .leftJoin(projects, eq(projects.id, closingPayments.projectId))
          .leftJoin(workspaces, eq(workspaces.id, closingPayments.workspaceId))
          .where(eq(closingRefunds.reference, reference))
      : []

  if (refund?.state !== "on_its_way") {
    throw voucherNotFound()
  }

  return {
    amount: refund.amount,
    currency: refund.currency,
    chargeReference: refund.chargeReference,
    payer: refund.payer,
    ownerKind: refund.projectId ? ("project" as const) : ("workspace" as const),
    ownerId: refund.projectId ?? refund.workspaceId!,
    ownerName: refund.projectName ?? refund.workspaceName!,
  }
}

// What a button of the practice page does: the practice provider gives this answer about
// the refund from now on, and tells Academy to ask for it, as Paystack's message would.
export async function practiseRefund({
  ctx,
  input: { reference, result },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { reference: string; result: PracticeRefundResult }
  now?: Date
}): Promise<{ ownerId: string }> {
  const { chargeReference, ownerId } = await readPracticeRefund({
    ctx,
    input: { reference },
  })

  answerPracticeRefund(
    chargeReference,
    reference,
    result === "arrive"
      ? { state: "refunded", refundedAt: now }
      : { state: "failed", errorCode: "Declined" }
  )
  await recordRefundsOf(
    { database: ctx.database, provider: practiceProvider, now },
    chargeReference
  )

  return { ownerId }
}
