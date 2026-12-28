import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { eq } from "drizzle-orm"
import { randomBytes } from "node:crypto"

import {
  closingCharges,
  closingPayments,
  closingRefunds,
  workspaceLog,
} from "@/db/schema"
import { moneyText } from "@/lib/closing-payment"
import {
  broughtIn,
  countedBackAfter,
  countsNow,
  givenBack,
  isOnItsWay,
  mayRefund,
  refundFields,
  refundMessages,
  refundToRetry,
  type RefundFields,
} from "@/lib/refunds"
import { rememberAsk } from "@/server/closing-fee/ask-shares"
import type { PaymentOwner } from "@/server/closing-fee/payment-owner"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { requireFinance } from "@/server/vouchers/read-vouchers"
import { voucherNotFound } from "@/server/vouchers/voucher-errors"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { changeAsFinance, changeOwnerAsFinance, refuse } from "./in-finance"
import {
  lockCharge,
  lockCharges,
  placeOfCharge,
  type ChargeWithRefunds,
} from "./refund-rows"
import { sendRefunds } from "./send-refunds"
import { lockCoveredDesign, takeFeeBack } from "./take-fee-back"

type Asked<Input> = {
  ctx: ActionContext
  input: Input
  provider?: PaymentProvider
  now?: Date
}

const notThere = voucherNotFound

export function reasonIn(input: RefundFields): string {
  const parsed = refundFields.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  return parsed.data.reason
}

export function sending(
  provider: PaymentProvider | undefined
): PaymentProvider {
  if (!provider) {
    throw refuse(refundMessages.off)
  }

  return provider
}

// Saves a refund before the provider is asked, with the charge locked. No amount comes
// from the browser. However it was worked out, the refunds that hold never add up to
// more than the charge brought in.
export async function saveRefund(
  transaction: Transaction,
  {
    charge,
    amount,
    reason,
    owner,
    actor,
    now,
    logWorkspace = true,
  }: {
    charge: ChargeWithRefunds
    amount: number
    reason: string
    owner: PaymentOwner
    actor: string
    now: Date
    // refundPlan writes one workspace_log line for the whole plan refund.
    logWorkspace?: boolean
  }
): Promise<string> {
  if (
    amount <= 0 ||
    isOnItsWay(charge.refunds) ||
    givenBack(charge.refunds) + amount > broughtIn(charge)
  ) {
    throw refuse(refundMessages.already)
  }

  const reference = `acr-${randomBytes(16).toString("hex")}`

  await transaction
    .update(closingCharges)
    .set({ countedBack: countedBackAfter(charge, charge.refunds, amount) })
    .where(eq(closingCharges.id, charge.id))

  const [refund] = await transaction
    .insert(closingRefunds)
    .values({
      amount,
      reason,
      reference,
      chargeId: charge.id,
      createdBy: actor,
      createdAt: now,
    })
    .returning({ id: closingRefunds.id })

  const summary = `${moneyText(amount, charge.currency)} of ${charge.reference}`

  if ("projectId" in owner) {
    await writeAudit(
      transaction,
      {
        recordId: null,
        projectId: owner.projectId,
        actor,
        action: "updated",
        reason,
        at: now,
      },
      [
        {
          field: "closing_refund",
          oldValue: null,
          newValue: summary,
        },
      ]
    )
  } else if (logWorkspace) {
    await transaction.insert(workspaceLog).values({
      workspaceId: owner.workspaceId,
      actorId: actor,
      action: "plan_refunded",
      oldValue: null,
      newValue: { charge: summary, reason },
      createdAt: now,
    })
  }

  return refund!.id
}

// Gives back what may go back of one charge: what was paid too much, and of a fee or plan
// purchase that is not settled also what counted, which then counts no more. Changes no
// plan.
export async function refundCharge({
  ctx,
  input: { chargeId, ...input },
  provider = currentProvider(),
  now = new Date(),
}: Asked<RefundFields & { chargeId: string }>): Promise<void> {
  await requireFinance(ctx.database, ctx.actor)

  const place = isUuid(chargeId)
    ? await placeOfCharge(ctx.database, chargeId)
    : undefined

  if (!place) {
    throw notThere()
  }

  const { target, refundId } = await changeOwnerAsFinance(
    { ctx, ...place },
    async ({ transaction, actor, owner, target, payment }) => {
      const reason = reasonIn(input)

      sending(provider)

      const charge = await lockCharge(transaction, chargeId)

      if (!charge) {
        throw notThere()
      }

      const isSettled = payment.settledAt !== null && payment.endedAt === null
      const amount = mayRefund(charge, charge.refunds, isSettled)

      if (
        amount === 0 &&
        isSettled &&
        !isOnItsWay(charge.refunds) &&
        givenBack(charge.refunds) === 0
      ) {
        throw refuse(
          "workspaceId" in owner
            ? refundMessages.onlyWholePlan
            : refundMessages.onlyWhole
        )
      }

      const refundId = await saveRefund(transaction, {
        charge,
        amount,
        reason,
        actor,
        now,
        owner,
      })

      // They have a share again, and two days before they are reminded of it.
      if (payment.isSplit && !payment.endedAt && countsNow(charge) > 0) {
        await rememberAsk(transaction, {
          paymentId: payment.id,
          personId: charge.personId,
          now,
        })
      }

      return { target, refundId }
    }
  )

  await sendRefunds(ctx, {
    provider: sending(provider),
    target,
    refundIds: [refundId],
    now,
  })
}

// Gives back everything a settled fee brought in and that was not refunded before, one
// refund for each charge, and takes back what the fee unlocked.
export async function refundFee({
  ctx,
  input: { paymentId, ...input },
  provider = currentProvider(),
  now = new Date(),
}: Asked<RefundFields & { paymentId: string }>): Promise<void> {
  await requireFinance(ctx.database, ctx.actor)

  const projectId = await projectOfPayment(ctx, paymentId)

  const { project, refundIds } = await changeAsFinance(
    { ctx, projectId, paymentId },
    async ({ transaction, actor, project, payment }) => {
      const reason = reasonIn(input)

      sending(provider)

      if (payment.endedAt) {
        throw refuse(refundMessages.already)
      }

      if (payment.settledHow !== "paid") {
        throw refuse(refundMessages.notWithMoney)
      }

      // Both projects before any charge.
      await lockCoveredDesign(transaction, paymentId)

      const charges = await lockCharges(transaction, paymentId)

      if (charges.some(({ refunds }) => isOnItsWay(refunds))) {
        throw refuse(refundMessages.stillOnItsWay)
      }

      const refundIds: string[] = []

      for (const charge of charges) {
        const amount = broughtIn(charge) - givenBack(charge.refunds)

        if (amount > 0) {
          refundIds.push(
            await saveRefund(transaction, {
              charge,
              amount,
              reason,
              owner: { projectId },
              actor,
              now,
            })
          )
        }
      }

      await takeFeeBack(transaction, { payment, project, actor, reason, now })

      return { project, refundIds }
    }
  )

  await sendRefunds(ctx, {
    provider: sending(provider),
    target: { kind: "project", project },
    refundIds,
    isWhole: true,
    now,
  })
}

// The project a payment is of, which never changes. The caller has checked who asks.
export async function projectOfPayment(
  { database }: Pick<ActionContext, "database">,
  paymentId: string
): Promise<string> {
  const [payment] = isUuid(paymentId)
    ? await database
        .select({ projectId: closingPayments.projectId })
        .from(closingPayments)
        .where(eq(closingPayments.id, paymentId))
    : []

  // Nor is there one for a plan, which belongs to a workspace.
  if (!payment?.projectId) {
    throw notThere()
  }

  return payment.projectId
}

// The charge of a failed refund, and the refund itself, held for whoever tries it again
// or paid it back. Refused once a later refund gave that money back.
export async function lockFailed(transaction: Transaction, refundId: string) {
  const [known] = await transaction
    .select({ chargeId: closingRefunds.chargeId })
    .from(closingRefunds)
    .where(eq(closingRefunds.id, refundId))

  const charge = (await lockCharge(transaction, known!.chargeId))!
  const failed = refundToRetry(charge, charge.refunds)

  if (failed?.id !== refundId) {
    throw refuse(refundMessages.already)
  }

  return { charge, failed }
}

export async function placeOfRefund(
  { database }: Pick<ActionContext, "database">,
  refundId: string
) {
  const [refund] = isUuid(refundId)
    ? await database
        .select({ chargeId: closingRefunds.chargeId })
        .from(closingRefunds)
        .where(eq(closingRefunds.id, refundId))
    : []

  const place = refund && (await placeOfCharge(database, refund.chargeId))

  if (!place) {
    throw notThere()
  }

  return place
}

// Sends the money of a failed refund once more, as a refund of its own, for the same
// reason.
export async function retryRefund({
  ctx,
  input: { refundId },
  provider = currentProvider(),
  now = new Date(),
}: Asked<{ refundId: string }>): Promise<void> {
  await requireFinance(ctx.database, ctx.actor)

  const place = await placeOfRefund(ctx, refundId)

  const { target, again } = await changeOwnerAsFinance(
    { ctx, ...place },
    async ({ transaction, actor, owner, target }) => {
      sending(provider)

      const { charge, failed } = await lockFailed(transaction, refundId)

      return {
        target,
        again: await saveRefund(transaction, {
          charge,
          actor,
          now,
          owner,
          amount: failed.amount,
          reason: failed.reason,
        }),
      }
    }
  )

  await sendRefunds(ctx, {
    provider: sending(provider),
    target,
    refundIds: [again],
    now,
  })
}
