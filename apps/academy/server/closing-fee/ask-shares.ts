import type { Transaction } from "@imhogen/engine/audit"
import { notify } from "@imhogen/engine/notifications/notifications"
import { and, eq, isNull } from "drizzle-orm"

import {
  closingShareAsks,
  notifications,
  type ClosingPayment,
} from "@/db/schema"
import { pesewasText } from "@/lib/closing-payment"
import { planPath } from "@/lib/plan-page"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import { emailAbout } from "@/server/projects/tell-people"
import { closingFeeOf } from "@/server/workspaces/closing-fee"

import { ownerOf, type PaymentOwner } from "./payment-owner"
import { paymentOf } from "./payment-rows"
import { sharesFor, type PersonShare } from "./read-shares"
import { closingFeeWords, type ShareWords } from "./share-words"

type Asking = {
  about: ShareWords
  payment: ClosingPayment
  now: Date
}

// Starts the 48 hours of this person afresh, and answers the ID of the line.
export async function rememberAsk(
  transaction: Transaction,
  {
    paymentId,
    personId,
    now,
  }: { paymentId: string; personId: string; now: Date }
): Promise<string> {
  await transaction
    .delete(closingShareAsks)
    .where(
      and(
        eq(closingShareAsks.paymentId, paymentId),
        eq(closingShareAsks.personId, personId)
      )
    )

  const [ask] = await transaction
    .insert(closingShareAsks)
    .values({ paymentId, personId, askedAt: now })
    .returning({ id: closingShareAsks.id })

  return ask!.id
}

// The line in the bell and the email with their share, to one student.
async function tellShare(
  transaction: Transaction,
  { about, payment, now }: Asking,
  { person, share }: PersonShare
): Promise<QueuedEmail> {
  const askId = await rememberAsk(transaction, {
    paymentId: payment.id,
    personId: person.id,
    now,
  })

  const amount = pesewasText(share)

  // Also to someone who has just joined and did not know it.
  await notify(transaction, {
    personIds: [person.id],
    projectId: about.projectId,
    kind: "closing_fee_asked",
    title: about.title(amount),
    path: about.path,
  })

  return emailAbout(about.projectId, person, "closing_fee_asked", askId, () =>
    about.asked({
      name: person.name,
      share: amount,
      link: linkTo(about.path),
    })
  )
}

// Asks every student for their share, once somebody chose to split the payment. They
// are not told what they did themselves, but their 48 hours start too. The caller holds
// the project or the workspace, and sends the emails once the change is saved.
export async function askForShares(
  transaction: Transaction,
  { actor, ...asking }: Asking & { actor: string }
): Promise<QueuedEmail[]> {
  const emails: QueuedEmail[] = []

  for (const row of (await sharesFor(transaction, asking.payment)).rows) {
    if (row.share > 0 && row.person.id !== actor) {
      emails.push(await tellShare(transaction, asking, row))
    } else if (row.share > 0) {
      await rememberAsk(transaction, {
        paymentId: asking.payment.id,
        personId: actor,
        now: asking.now,
      })
    }
  }

  return emails
}

// Marks the bell lines that ask for a share read, as nobody is asked any more.
export async function clearAsks(
  transaction: Transaction,
  owner: PaymentOwner
): Promise<void> {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        "projectId" in owner
          ? eq(notifications.projectId, owner.projectId)
          : eq(notifications.path, planPath(owner.workspaceId)),
        eq(notifications.kind, "closing_fee_asked"),
        isNull(notifications.readAt)
      )
    )
}

// Takes back what students were asked for, before the choice changes.
export async function withdrawAsks(
  transaction: Transaction,
  payment: ClosingPayment
): Promise<void> {
  await transaction
    .delete(closingShareAsks)
    .where(eq(closingShareAsks.paymentId, payment.id))
  await clearAsks(transaction, ownerOf(payment))
}

// Asks one student for their share, if they have one.
export async function askOne(
  transaction: Transaction,
  { personId, ...asking }: Asking & { personId: string }
): Promise<QueuedEmail[]> {
  const { rows } = await sharesFor(transaction, asking.payment)
  const own = rows.find(({ person }) => person.id === personId)

  return own && own.share > 0 ? [await tellShare(transaction, asking, own)] : []
}

// Asks a student who has just joined a team that splits its fee. The caller holds the
// project, and sends the emails once the change is saved.
export async function askNewcomer(
  transaction: Transaction,
  {
    project,
    personId,
    now,
  }: { project: { id: string; name: string }; personId: string; now: Date }
): Promise<QueuedEmail[]> {
  const payment = await paymentOf(transaction, project.id)

  if (
    !payment?.isSplit ||
    payment.settledAt ||
    (await closingFeeOf(transaction, project.id)) !== "owed"
  ) {
    return []
  }

  return askOne(transaction, {
    personId,
    payment,
    now,
    about: closingFeeWords(project),
  })
}
