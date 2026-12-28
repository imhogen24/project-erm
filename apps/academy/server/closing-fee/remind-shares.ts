import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { and, asc, eq, isNull, lte } from "drizzle-orm"

import {
  closingPayments,
  closingShareAsks,
  projects,
  type ClosingPayment,
} from "@/db/schema"
import { pesewasText } from "@/lib/closing-payment"
import { isReminderTime } from "@/lib/working-days"
import {
  linkTo,
  sendQueued,
  type QueuedEmail,
} from "@/server/email/queued-email"
import { mayStillBuy } from "@/server/plans/may-buy"
import { openPurchaseOf, planWordsOf } from "@/server/plans/purchase-rows"
import { emailAbout } from "@/server/projects/tell-people"
import { oneByOne } from "@/server/supervisors/one-by-one"
import { closingFeeOf } from "@/server/workspaces/closing-fee"

import { lockOwner, ownerOf } from "./payment-owner"
import { mayStillPay, paymentOf } from "./payment-rows"
import { payingNow, sharesFor } from "./read-shares"
import { closingFeeWords, type ShareWords } from "./share-words"

const REMIND_AFTER_MS = 48 * 60 * 60 * 1000

type Context = Pick<ActionContext, "database" | "transport">

type Ask = {
  id: string
  paymentId: string
  personId: string
  projectId: string | null
  workspaceId: string | null
}

type Waiting = { payment: ClosingPayment; about: ShareWords }

// The fee of a project whose shares are still asked for.
async function waitingFee(
  transaction: Transaction,
  projectId: string
): Promise<Waiting | undefined> {
  const payment = await paymentOf(transaction, projectId)

  const [project] = await transaction
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))

  return project &&
    payment &&
    mayStillPay(project) &&
    (await closingFeeOf(transaction, projectId)) === "owed"
    ? { payment, about: closingFeeWords(project) }
    : undefined
}

// The same for the plan a workspace buys.
async function waitingPlan(
  transaction: Transaction,
  workspaceId: string,
  now: Date
): Promise<Waiting | undefined> {
  const payment = await openPurchaseOf(transaction, workspaceId)

  return payment && (await mayStillBuy(transaction, payment, now))
    ? { payment, about: await planWordsOf(transaction, payment) }
    : undefined
}

// Remembers the reminder of a share that still waits, and gives its email. Everything is
// read again with the project or the workspace locked, so of two runs at once the second
// finds nothing.
async function remind(
  { database }: Context,
  { id, paymentId, personId, ...owned }: Ask,
  now: Date
): Promise<QueuedEmail | undefined> {
  const owner = ownerOf(owned)

  return database.transaction(async (transaction) => {
    await lockOwner(transaction, owner)

    const waiting = await ("projectId" in owner
      ? waitingFee(transaction, owner.projectId)
      : waitingPlan(transaction, owner.workspaceId, now))

    if (waiting?.payment.id !== paymentId || waiting.payment.settledAt) {
      return undefined
    }

    const { payment, about } = waiting
    const { rows } = await sharesFor(transaction, payment)
    const own = rows.find(({ person }) => person.id === personId)
    const onItsWay = await payingNow(transaction, paymentId, ["waiting"])

    if (!own || own.share === 0 || onItsWay.has(personId)) {
      return undefined
    }

    const first = await transaction
      .update(closingShareAsks)
      .set({ remindedAt: now })
      .where(
        and(eq(closingShareAsks.id, id), isNull(closingShareAsks.remindedAt))
      )
      .returning({ id: closingShareAsks.id })

    return first.length === 0
      ? undefined
      : emailAbout(
          about.projectId,
          own.person,
          "closing_fee_asked",
          `${id}-reminder`,
          () =>
            about.reminder({
              name: own.person.name,
              share: pesewasText(own.share),
              link: linkTo(about.path),
            })
        )
  })
}

// Sends one email to each student whose share still waits 48 hours after it was asked
// for, on a working day from 9:00. One that fails is reported by the ID of its line, and
// the others go on.
export async function remindShares({
  ctx,
  now = new Date(),
}: {
  ctx: Context
  now?: Date
}): Promise<{ reminded: number; failed: string[] }> {
  if (!isReminderTime(now)) {
    return { reminded: 0, failed: [] }
  }

  const asks = await ctx.database
    .select({
      id: closingShareAsks.id,
      paymentId: closingShareAsks.paymentId,
      personId: closingShareAsks.personId,
      projectId: closingPayments.projectId,
      workspaceId: closingPayments.workspaceId,
    })
    .from(closingShareAsks)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingShareAsks.paymentId)
    )
    .where(
      and(
        isNull(closingShareAsks.remindedAt),
        lte(
          closingShareAsks.askedAt,
          new Date(now.getTime() - REMIND_AFTER_MS)
        ),
        eq(closingPayments.isSplit, true),
        isNull(closingPayments.settledAt),
        isNull(closingPayments.endedAt)
      )
    )
    .orderBy(asc(closingShareAsks.askedAt), asc(closingShareAsks.id))

  let reminded = 0

  const failed = await oneByOne("Closing share", asks, async (ask) => {
    const email = await remind(ctx, ask, now)

    if (email) {
      reminded += 1
      await sendQueued(ctx, [email])
    }
  })

  return { reminded, failed }
}
