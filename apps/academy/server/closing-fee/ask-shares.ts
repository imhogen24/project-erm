import type { Transaction } from "@imhogen/engine/audit"
import { and, eq } from "drizzle-orm"

import { closingShareAsks, type ClosingPayment } from "@/db/schema"
import { pesewasText } from "@/lib/closing-payment"
import { closingFeePath } from "@/lib/project-paths"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import { closingShareAsked } from "@/server/email/templates/closing-share"
import { clearWaiting } from "@/server/phases/tell-review"
import { emailAbout, tellPeople } from "@/server/projects/tell-people"
import { closingFeeOf } from "@/server/workspaces/closing-fee"

import { paymentOf } from "./payment-rows"
import { sharesFor, type PersonShare } from "./read-shares"

type Asking = {
  project: { id: string; name: string }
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
  { project, payment, now }: Asking,
  { person, share }: PersonShare
): Promise<QueuedEmail> {
  const askId = await rememberAsk(transaction, {
    paymentId: payment.id,
    personId: person.id,
    now,
  })

  const path = closingFeePath(project.id)
  const amount = pesewasText(share)

  await tellPeople(
    { transaction, actor: person.id, projectId: project.id },
    {
      to: [person],
      // Someone who has just joined did not know it.
      actorToo: true,
      kind: "closing_fee_asked",
      title: `Your share of the closing fee of ${project.name} is ${amount}`,
      path,
    }
  )

  return emailAbout(project.id, person, "closing_fee_asked", askId, () =>
    closingShareAsked({
      name: person.name,
      project: project.name,
      share: amount,
      link: linkTo(path),
    })
  )
}

// Asks every student for their share, once the leader chose to split the fee. The leader
// is not told what they did themselves, but their 48 hours start too. The caller holds
// the project, and sends the emails once the change is saved.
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

// Takes back what students were asked for, before the choice changes.
export async function withdrawAsks(
  transaction: Transaction,
  { id, projectId }: Pick<ClosingPayment, "id" | "projectId">
): Promise<void> {
  await transaction
    .delete(closingShareAsks)
    .where(eq(closingShareAsks.paymentId, id))
  await clearWaiting(transaction, ["closing_fee_asked"], { projectId })
}

// Asks a student who has just joined a team that splits its fee. The caller holds the
// project, and sends the emails once the change is saved.
export async function askNewcomer(
  transaction: Transaction,
  {
    project,
    personId,
    now,
  }: Pick<Asking, "project" | "now"> & { personId: string }
): Promise<QueuedEmail[]> {
  const payment = await paymentOf(transaction, project.id)

  if (
    !payment?.isSplit ||
    payment.settledAt ||
    (await closingFeeOf(transaction, project.id)) !== "owed"
  ) {
    return []
  }

  const { rows } = await sharesFor(transaction, payment)
  const own = rows.find(({ person }) => person.id === personId)

  return own && own.share > 0
    ? [await tellShare(transaction, { project, payment, now }, own)]
    : []
}
