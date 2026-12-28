import type { ActionContext } from "@imhogen/engine/context"
import { and, asc, eq, isNull, lte } from "drizzle-orm"

import { closingPayments, closingShareAsks, projects } from "@/db/schema"
import { pesewasText } from "@/lib/closing-payment"
import { closingFeePath } from "@/lib/project-paths"
import { isReminderTime } from "@/lib/working-days"
import {
  linkTo,
  sendQueued,
  type QueuedEmail,
} from "@/server/email/queued-email"
import { closingShareReminder } from "@/server/email/templates/closing-share"
import { emailAbout } from "@/server/projects/tell-people"
import { lockProject } from "@/server/projects/with-project"
import { oneByOne } from "@/server/supervisors/one-by-one"
import { closingFeeOf } from "@/server/workspaces/closing-fee"

import { mayStillPay, paymentOf } from "./payment-rows"
import { payingNow, sharesFor } from "./read-shares"

const REMIND_AFTER_MS = 48 * 60 * 60 * 1000

type Context = Pick<ActionContext, "database" | "transport">

type Ask = {
  id: string
  paymentId: string
  personId: string
  projectId: string
}

// Remembers the reminder of a share that still waits, and gives its email. Everything is
// read again with the project locked, so of two runs at once the second finds nothing.
async function remind(
  { database }: Context,
  { id, paymentId, personId, projectId }: Ask,
  now: Date
): Promise<QueuedEmail | undefined> {
  return database.transaction(async (transaction) => {
    await lockProject(transaction, projectId)

    const payment = await paymentOf(transaction, projectId)

    const [project] = await transaction
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))

    if (
      !project ||
      !mayStillPay(project) ||
      payment?.id !== paymentId ||
      payment.settledAt ||
      (await closingFeeOf(transaction, projectId)) !== "owed"
    ) {
      return undefined
    }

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
          projectId,
          own.person,
          "closing_fee_asked",
          `${id}-reminder`,
          () =>
            closingShareReminder({
              name: own.person.name,
              project: project.name,
              share: pesewasText(own.share),
              link: linkTo(closingFeePath(projectId)),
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
