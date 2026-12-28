import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, ne } from "drizzle-orm"
import { randomBytes } from "node:crypto"

import { closingCharges, people } from "@/db/schema"
import type { PayWhat } from "@/lib/closing-choice"
import {
  closingFeeMessages,
  CURRENCY,
  leftOf,
  pesewasText,
} from "@/lib/closing-payment"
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
import { recordEarlier } from "./earlier-charges"
import { countedFor, mayStillPay, paymentOf } from "./payment-rows"
import { sharesFor } from "./read-shares"

const refuse = (message: string) => new EngineError("INVALID_STATE", message)

function assertStudent({ roles }: Pick<OpenedProject, "roles">) {
  if (!roles.some(isStudentRole)) {
    throw new EngineError("FORBIDDEN", closingFeeMessages.studentsOnly)
  }
}

// The started payment of a project that owes its fee, and what this person pays of it:
// their share, or all that is left.
async function toPay(
  database: Reader,
  { project, actor, what }: { project: Project; actor: string; what: PayWhat }
) {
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

  if (what === "left") {
    return { payment, amount: left }
  }

  const { rows } = await sharesFor(database, payment)
  const own = rows.find(({ person }) => person.id === actor)

  if (!own || own.share === 0) {
    throw refuse(closingFeeMessages.noShare)
  }

  return { payment, amount: own.share }
}

// Opens a payment page for the person's share of the closing fee, or for all that is left
// of it, and gives its address.
// Any student, once the leader has started the payment. The amount is worked out here,
// before and after asking about earlier charges: nothing is paid when it changed
// meanwhile, or since the page was opened. The charge is saved before its page opens, so no money arrives unknown. No
// call to the provider runs inside a transaction.
export async function payFee({
  ctx,
  input: { projectId, what = "left", shown },
  provider = currentProvider(),
  now = new Date(),
}: {
  ctx: ActionContext
  // `shown` is the amount the person read on the button, such as "GHS 50". It is only
  // compared, and never what is paid.
  input: { projectId: string; what?: PayWhat; shown?: string }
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

  const before = await toPay(database, {
    project: opened.project,
    actor,
    what,
  })

  if (shown !== undefined && shown !== pesewasText(before.amount)) {
    throw refuse(closingFeeMessages.amountChanged)
  }

  await recordEarlier(
    { database, provider, now },
    { projectId, refusal: closingFeeMessages.notOpened }
  )

  const reference = `acf-${randomBytes(16).toString("hex")}`

  const { amount, email } = await changeProject(
    { ctx, projectId, allows: mayStillPay },
    async ({ transaction, project, roles }) => {
      assertStudent({ roles })

      const { payment, amount } = await toPay(transaction, {
        project,
        actor,
        what,
      })

      if (payment.id !== before.payment.id || amount !== before.amount) {
        throw refuse(closingFeeMessages.amountChanged)
      }

      const [person] = await transaction
        .select({ email: people.email })
        .from(people)
        .where(eq(people.id, actor))

      await transaction.insert(closingCharges).values({
        paymentId: payment.id,
        personId: actor,
        amount,
        reference,
        createdAt: now,
      })

      return { amount, email: person!.email }
    }
  )

  try {
    return await provider.openPage({
      email,
      amount,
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
