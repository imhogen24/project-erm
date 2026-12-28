import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, ne } from "drizzle-orm"
import { randomBytes } from "node:crypto"

import type { Database } from "@imhogen/engine/db"
import { closingCharges, closingPayments, people } from "@/db/schema"
import { closingFeeMessages, CURRENCY, leftOf } from "@/lib/closing-payment"
import { chargePath } from "@/lib/project-paths"
import { linkTo } from "@/server/email/queued-email"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { PaymentProviderError } from "@/server/payments/provider-error"
import {
  projectNotActive,
  projectNotFound,
} from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import {
  changeProject,
  openProject,
  type OpenedProject,
  type Project,
} from "@/server/projects/with-project"

import { assertOwed } from "./assert-owed"
import { countedFor, mayStillPay, paymentOf, unfinished } from "./payment-rows"
import { recordCharge } from "./record-charge"

const refuse = (message: string) => new EngineError("INVALID_STATE", message)

function assertStudent({ roles }: Pick<OpenedProject, "roles">) {
  if (!roles.some(isStudentRole)) {
    throw new EngineError("FORBIDDEN", closingFeeMessages.studentsOnly)
  }
}

// The started payment of a project that owes its fee, and what is left of it.
async function toPay(database: Reader, project: Project) {
  await assertOwed(database, project)

  const payment = await paymentOf(database, project.id)

  if (!payment) {
    throw refuse(closingFeeMessages.notStarted)
  }

  const left = leftOf({
    amount: payment.amount,
    counted: await countedFor(database, payment.id),
  })

  if (payment.settledAt || left === 0) {
    throw refuse(closingFeeMessages.paidAlready)
  }

  return { payment, left }
}

// Records what was paid on earlier pages of this project, so nobody pays twice.
async function recordEarlier(
  database: Database,
  provider: PaymentProvider,
  projectId: string,
  now: Date
) {
  const earlier = await database
    .select({ reference: closingCharges.reference })
    .from(closingCharges)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingCharges.paymentId)
    )
    .where(and(eq(closingPayments.projectId, projectId), unfinished(now)))

  await Promise.all(
    earlier.map(({ reference }) =>
      recordCharge({ database, provider, now }, reference)
    )
  )
}

// A failed call to the provider, in the words people read. Anything else goes on.
async function orNotOpened<Result>(call: Promise<Result>): Promise<Result> {
  try {
    return await call
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      throw refuse(closingFeeMessages.notOpened)
    }

    throw error
  }
}

// Opens a payment page for all that is left of the closing fee, and gives its address.
// Any student, once the leader has started the payment. The amount is worked out here,
// before and after asking about earlier charges: nothing is paid when it changed
// meanwhile. The charge is saved before its page opens, so no money arrives unknown. No
// call to the provider runs inside a transaction.
export async function payFee({
  ctx,
  input: { projectId },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  provider?: PaymentProvider
  now?: Date
}): Promise<{ url: string }> {
  const { database, actor } = ctx
  const opened = await openProject({ ctx, input: { projectId } })

  assertStudent(opened)

  if (!provider) {
    throw projectNotFound()
  }

  if (!mayStillPay(opened.project)) {
    throw projectNotActive(opened.project)
  }

  const before = await toPay(database, opened.project)

  await orNotOpened(recordEarlier(database, provider, projectId, now))

  const reference = `acf-${randomBytes(16).toString("hex")}`

  const { left, email } = await changeProject(
    { ctx, projectId, allows: mayStillPay },
    async ({ transaction, project, roles }) => {
      assertStudent({ roles })

      const { payment, left } = await toPay(transaction, project)

      if (payment.id !== before.payment.id || left !== before.left) {
        throw refuse(closingFeeMessages.amountChanged)
      }

      const [person] = await transaction
        .select({ email: people.email })
        .from(people)
        .where(eq(people.id, actor))

      await transaction.insert(closingCharges).values({
        paymentId: payment.id,
        personId: actor,
        amount: left,
        reference,
        createdAt: now,
      })

      return { left, email: person!.email }
    }
  )

  try {
    return await provider.openPage({
      email,
      amount: left,
      currency: CURRENCY,
      reference,
      returnTo: linkTo(chargePath(projectId, reference)),
    })
  } catch (error) {
    const errorCode =
      error instanceof PaymentProviderError ? error.code : "unknown_error"

    await database
      .update(closingCharges)
      .set({ state: "failed", errorCode })
      .where(
        and(
          eq(closingCharges.reference, reference),
          ne(closingCharges.state, "paid")
        )
      )
    console.error(`No payment page opened: ${errorCode}`)

    throw refuse(closingFeeMessages.notOpened)
  }
}
