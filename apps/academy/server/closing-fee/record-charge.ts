import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { systemActor } from "@imhogen/engine/system"
import { eq } from "drizzle-orm"

import type { Database } from "@imhogen/engine/db"
import type { ChargeState } from "@/db/closing-lists"
import {
  closingCharges,
  closingPayments,
  projectDetails,
  projects,
  workspaces,
  type ClosingCharge,
  type ClosingPayment,
} from "@/db/schema"
import { countArrival, CURRENCY, leftOf } from "@/lib/closing-payment"
import type { Found, PaymentProvider } from "@/server/payments/provider"
import { lockProject } from "@/server/projects/with-project"
import { limitsOf } from "@/server/workspaces/check-limit"

import { ASKED_FOR_MS, countedFor, mayStillPay } from "./payment-rows"
import { settleFee } from "./settle-fee"

type Paid = Extract<Found, { state: "paid" }>

async function chargeOf(
  transaction: Transaction,
  { chargeId, projectId }: { chargeId: string; projectId: string }
) {
  // The project first, then the charge, as every change of a project is locked.
  await lockProject(transaction, projectId)

  const [charge] = await transaction
    .select()
    .from(closingCharges)
    .where(eq(closingCharges.id, chargeId))
    .for("update")

  return charge!
}

// What is left for money to count towards, or null when it counts nothing: the payment
// ended, the project was closed early, or it owes no fee now.
async function leftFor(
  transaction: Transaction,
  payment: ClosingPayment
): Promise<{ project: { id: string; name: string }; left: number | null }> {
  const [standing] = await transaction
    .select({
      project: projects,
      unlockedAt: projectDetails.cleanCopyUnlockedAt,
      plan: workspaces.plan,
      planEndsOn: workspaces.planEndsOn,
      ownLimits: workspaces.ownLimits,
    })
    .from(projects)
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .where(eq(projects.id, payment.projectId))

  const { project, unlockedAt, ...plan } = standing!

  const counts =
    payment.endedAt === null &&
    payment.settledAt === null &&
    unlockedAt === null &&
    mayStillPay(project) &&
    limitsOf(plan).paysClosingFee

  return {
    project,
    left: counts
      ? leftOf({
          amount: payment.amount,
          counted: await countedFor(transaction, payment.id),
        })
      : null,
  }
}

// What a charge says in the audit log: its state, and the money or the reason with it.
// Amounts are in pesewas.
const chargeText = ({
  state,
  counted,
  tooMuch,
  currency,
  method,
  errorCode,
}: Pick<ClosingCharge, "state"> & Partial<ClosingCharge>) =>
  [
    state,
    ...(state === "paid"
      ? [
          `counted ${counted ?? 0}`,
          `too much ${tooMuch ?? 0}`,
          currency ?? "",
          method ?? "",
        ]
      : [errorCode ?? ""]),
  ]
    .filter(Boolean)
    .join(", ")

// The audit line of a charge that changed, by its ID and never its reference, which
// opens its payment page. An answer that changes nothing writes none.
async function auditCharge(
  transaction: Transaction,
  {
    charge,
    after,
    projectId,
    actor,
    now,
  }: {
    charge: ClosingCharge
    after: Pick<ClosingCharge, "state"> & Partial<ClosingCharge>
    projectId: string
    actor: string
    now: Date
  }
): Promise<void> {
  const [oldValue, newValue] = [charge, after].map(chargeText)

  if (oldValue === newValue) {
    return
  }

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated", at: now },
    [{ field: `closing_charge ${charge.id}`, oldValue, newValue }]
  )
}

async function recordMoney(
  transaction: Transaction,
  charge: ClosingCharge,
  paid: Paid,
  now: Date
): Promise<void> {
  const [payment] = await transaction
    .select()
    .from(closingPayments)
    .where(eq(closingPayments.id, charge.paymentId))

  const isAsAsked = paid.currency === CURRENCY && paid.amount === charge.amount
  const { project, left } = await leftFor(transaction, payment!)

  const { counted, tooMuch } = countArrival({
    left: isAsAsked ? left : null,
    arrived: paid.amount,
  })

  if (!isAsAsked) {
    console.error(
      `Closing charge ${charge.id} asked for ${charge.amount} ${CURRENCY} and brought ${paid.amount} ${paid.currency}. None of it counts.`
    )
  }

  const after = {
    state: "paid" as const,
    counted,
    tooMuch,
    currency: paid.currency,
    method: paid.method,
    errorCode: null,
    paidAt: paid.paidAt,
    recordedAt: now,
  }

  await transaction
    .update(closingCharges)
    .set(after)
    .where(eq(closingCharges.id, charge.id))

  await auditCharge(transaction, {
    charge,
    after,
    projectId: project.id,
    actor: charge.personId,
    now,
  })

  if (left !== null && counted > 0 && counted === left) {
    await settleFee(transaction, {
      paymentId: charge.paymentId,
      how: "paid",
      project,
      actor: charge.personId,
      now,
    })
  }
}

// Where a charge that brought in nothing stands after this answer.
function stateAfter(
  charge: ClosingCharge,
  found: Found,
  now: Date
): ChargeState {
  const age = now.getTime() - charge.createdAt.getTime()

  // The last look, whatever it says: also one that failed is not asked about again.
  if (age >= ASKED_FOR_MS) {
    return "expired"
  }

  // Money that is none, such as an amount of 0, did not go through either.
  if (found.state === "failed" || found.state === "paid") {
    return "failed"
  }

  // One that failed on its page and was left there has still failed.
  if (found.state === "left") {
    return charge.state === "waiting" ? "open" : charge.state
  }

  return "waiting"
}

// Records the result of a charge: the one way money gets into Academy. The return from
// the payment page, the provider's message and the hourly job all call it. It believes
// none of them, asks the provider about the reference, and uses that answer. One that is
// recorded stays as it is, so the same message can arrive ten times. Money is recorded
// whatever the project's status is. Undefined for a reference Academy never made.
// It throws while the provider does not answer.
export async function recordCharge(
  {
    database,
    provider,
    now = new Date(),
  }: { database: Database; provider: PaymentProvider; now?: Date },
  reference: string
): Promise<ChargeState | undefined> {
  const [known] = await database
    .select({
      chargeId: closingCharges.id,
      state: closingCharges.state,
      projectId: closingPayments.projectId,
    })
    .from(closingCharges)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingCharges.paymentId)
    )
    .where(eq(closingCharges.reference, reference))

  if (!known || known.state === "paid") {
    return known?.state
  }

  // Before the transaction: a slow answer must hold no lock.
  const found = await provider.lookUp(reference)

  return database.transaction(async (transaction) => {
    const charge = await chargeOf(transaction, known)

    if (charge.state === "paid") {
      return charge.state
    }

    if (found.state === "paid" && found.amount > 0) {
      await recordMoney(transaction, charge, found, now)

      return "paid"
    }

    const after = {
      state: stateAfter(charge, found, now),
      errorCode: found.state === "failed" ? found.errorCode : charge.errorCode,
    }

    await transaction
      .update(closingCharges)
      .set(after)
      .where(eq(closingCharges.id, charge.id))

    // By the app: nobody but the provider said so.
    await auditCharge(transaction, {
      charge,
      after,
      projectId: known.projectId,
      actor: systemActor,
      now,
    })

    const { state } = after

    return state
  })
}
