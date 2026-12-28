import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { Database } from "@imhogen/engine/db"
import { notify } from "@imhogen/engine/notifications/notifications"
import { systemActor } from "@imhogen/engine/system"
import { and, asc, eq, inArray, lt } from "drizzle-orm"

import type { RefundState } from "@/db/closing-lists"
import {
  closingCharges,
  closingRefunds,
  people,
  personCompanyRoles,
  projects,
  workspaceLog,
  workspaces,
} from "@/db/schema"
import { moneyText } from "@/lib/closing-payment"
import { paymentPath } from "@/lib/finance-payments"
import { broughtIn, givenBack } from "@/lib/refunds"
import {
  lockOwner,
  type PaymentOwner,
} from "@/server/closing-fee/payment-owner"
import type { PaymentProvider, RefundFound } from "@/server/payments/provider"
import { oneByOne } from "@/server/supervisors/one-by-one"

import {
  lockCharge,
  placeOfCharge,
  type ChargeWithRefunds,
} from "./refund-rows"

// By then the provider's own message has usually told how it went.
const ASK_AFTER_MS = 15 * 60 * 1000

// The provider has never heard of it, so nothing was sent.
const NOT_RECEIVED = "not_received"

// A line in the bell of every one of IMHOGEN's finance staff.
async function tellFinance(
  transaction: Transaction,
  {
    charge,
    amount,
    owner,
  }: { charge: ChargeWithRefunds; amount: number; owner: PaymentOwner }
) {
  const staff = await transaction
    .select({ id: personCompanyRoles.personId })
    .from(personCompanyRoles)
    .where(eq(personCompanyRoles.role, "Finance"))

  const [payer] = await transaction
    .select({ name: people.name })
    .from(people)
    .where(eq(people.id, charge.personId))

  if ("projectId" in owner) {
    const [project] = await transaction
      .select({ name: projects.name, requestId: projects.requestId })
      .from(projects)
      .where(eq(projects.id, owner.projectId))

    await notify(transaction, {
      personIds: staff.map(({ id }) => id),
      kind: "refund_failed",
      title: `The refund of ${moneyText(amount, charge.currency)} to ${payer!.name} failed`,
      text: `${project!.requestId}, ${project!.name}`,
      projectId: owner.projectId,
      path: paymentPath(owner.projectId),
    })

    return
  }

  const [workspace] = await transaction
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, owner.workspaceId))

  await notify(transaction, {
    personIds: staff.map(({ id }) => id),
    kind: "refund_failed",
    title: `The refund of ${moneyText(amount, charge.currency)} to ${payer!.name} failed`,
    text: workspace!.name,
    path: paymentPath(owner.workspaceId),
  })
}

// Records what the provider said of a refund, and answers where it stands. One that is
// over stays as it is, so the same message can arrive ten times. A failed one can still
// turn out to have arrived, as long as no later refund gave the same money back.
export async function recordAnswer(
  database: Database,
  {
    refundId,
    chargeId,
    found,
    now,
  }: { refundId: string; chargeId: string; found: RefundFound; now: Date }
): Promise<RefundState> {
  const { owner } = (await placeOfCharge(database, chargeId))!

  return database.transaction(async (transaction) => {
    await lockOwner(transaction, owner)

    const charge = (await lockCharge(transaction, chargeId))!
    const refund = charge.refunds.find(({ id }) => id === refundId)!

    const isNews =
      refund.state === "on_its_way"
        ? found.state !== "waiting"
        : refund.state === "failed" && found.state === "refunded"

    if (!isNews || found.state === "waiting") {
      return refund.state
    }

    if (
      refund.state === "failed" &&
      givenBack(charge.refunds) + refund.amount > broughtIn(charge)
    ) {
      console.error(
        `Refund ${refund.id} arrived after it had failed and was paid back again.`
      )

      return refund.state
    }

    await transaction
      .update(closingRefunds)
      .set(
        found.state === "refunded"
          ? {
              state: "refunded",
              finishedAt: found.refundedAt,
              errorCode: null,
            }
          : { state: "failed", finishedAt: now, errorCode: found.errorCode }
      )
      .where(eq(closingRefunds.id, refund.id))

    if ("projectId" in owner) {
      await writeAudit(
        transaction,
        {
          recordId: null,
          projectId: owner.projectId,
          actor: systemActor,
          action: "updated",
          at: now,
        },
        [
          {
            field: "closing_refund",
            oldValue: { reference: refund.reference, state: refund.state },
            newValue: { reference: refund.reference, state: found.state },
          },
        ]
      )
    } else {
      await transaction.insert(workspaceLog).values({
        workspaceId: owner.workspaceId,
        actorId: systemActor,
        action: "plan_refunded",
        oldValue: { reference: refund.reference, state: refund.state },
        newValue: { reference: refund.reference, state: found.state },
        createdAt: now,
      })
    }

    if (found.state === "failed") {
      await tellFinance(transaction, {
        charge,
        owner,
        amount: refund.amount,
      })
    }

    return found.state
  })
}

type Asking = { database: Database; provider: PaymentProvider; now?: Date }

// Asks the provider about the refunds of a charge that are not over, and records its
// answer. The provider's message calls it with the charge's reference, and believes
// nothing else of what was sent. Nothing happens for a reference Academy never made. It
// throws while the provider does not answer.
export async function recordRefundsOf(
  { database, provider, now = new Date() }: Asking,
  chargeReference: string
): Promise<void> {
  const refunds = await database
    .select({ refund: closingRefunds })
    .from(closingRefunds)
    .innerJoin(closingCharges, eq(closingCharges.id, closingRefunds.chargeId))
    .where(
      and(
        eq(closingCharges.reference, chargeReference),
        inArray(closingRefunds.state, ["on_its_way", "failed"])
      )
    )
    .orderBy(asc(closingRefunds.createdAt), asc(closingRefunds.id))

  if (refunds.length === 0) {
    return
  }

  const answers = await provider.lookUpRefunds({
    chargeReference,
    since: refunds[0]!.refund.createdAt,
  })

  for (const { refund } of refunds) {
    const found = answers.get(refund.reference)

    if (found) {
      await recordAnswer(database, {
        refundId: refund.id,
        chargeId: refund.chargeId,
        found,
        now,
      })
    }
  }
}

export type AskedAboutRefunds = {
  refunded: number
  refundsFailed: number
  // The ids of the refunds the provider said nothing of. The next run asks again.
  failed: string[]
}

// Asks about every refund that has been on its way for 15 minutes. One the provider does
// not know was never sent, and fails, so that finance staff can try again.
export async function askAboutRefunds({
  database,
  provider,
  now = new Date(),
}: {
  database: Database
  // Undefined while payments cannot be taken.
  provider: PaymentProvider | undefined
  now?: Date
}): Promise<AskedAboutRefunds> {
  const counts = { refunded: 0, refundsFailed: 0 }

  if (!provider) {
    return { ...counts, failed: [] }
  }

  const waiting = await database
    .select({
      id: closingRefunds.id,
      reference: closingRefunds.reference,
      chargeId: closingRefunds.chargeId,
      since: closingRefunds.createdAt,
      chargeReference: closingCharges.reference,
    })
    .from(closingRefunds)
    .innerJoin(closingCharges, eq(closingCharges.id, closingRefunds.chargeId))
    .where(
      and(
        eq(closingRefunds.state, "on_its_way"),
        lt(closingRefunds.createdAt, new Date(now.getTime() - ASK_AFTER_MS))
      )
    )
    .orderBy(asc(closingRefunds.createdAt), asc(closingRefunds.id))

  const failed = await oneByOne("Closing refund", waiting, async (refund) => {
    const answers = await provider.lookUpRefunds(refund)

    const state = await recordAnswer(database, {
      refundId: refund.id,
      chargeId: refund.chargeId,
      found: answers.get(refund.reference) ?? {
        state: "failed",
        errorCode: NOT_RECEIVED,
      },
      now,
    })

    if (state === "refunded") {
      counts.refunded += 1
    } else if (state === "failed") {
      counts.refundsFailed += 1
    }
  })

  return { ...counts, failed }
}
