import type { ActionContext } from "@imhogen/engine/context"
import { and, eq, inArray } from "drizzle-orm"

import type { ChargeState } from "@/db/closing-lists"
import { closingCharges, closingPayments } from "@/db/schema"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { PaymentProviderError } from "@/server/payments/provider-error"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import { openProject } from "@/server/projects/with-project"

import { recordCharge } from "./record-charge"

// How a try to pay went, asked by a student of its project who comes back from the
// payment page or waits for it. While the provider does not answer the charge waits.
export async function checkCharge({
  ctx,
  input: { projectId, reference },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; reference: string }
  provider?: PaymentProvider
  now?: Date
}): Promise<ChargeState> {
  const { database } = ctx
  const { roles } = await openProject({ ctx, input: { projectId } })

  const [charge] = await database
    .select({ id: closingCharges.id, state: closingCharges.state })
    .from(closingCharges)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingCharges.paymentId)
    )
    .where(
      and(
        eq(closingCharges.reference, reference),
        eq(closingPayments.projectId, projectId)
      )
    )

  if (!charge || !roles.some(isStudentRole)) {
    throw projectNotFound()
  }

  if (!provider) {
    return charge.state
  }

  try {
    return (
      (await recordCharge({ database, provider, now }, reference)) ??
      charge.state
    )
  } catch (error) {
    if (!(error instanceof PaymentProviderError)) {
      throw error
    }

    // Nobody knows yet whether it was paid, so nobody is told that it was not. That holds
    // for a failed one too: a person may try again on the same payment page.
    await database
      .update(closingCharges)
      .set({ state: "waiting" })
      .where(
        and(
          eq(closingCharges.id, charge.id),
          inArray(closingCharges.state, ["open", "failed"])
        )
      )

    return charge.state === "open" || charge.state === "failed"
      ? "waiting"
      : charge.state
  }
}
