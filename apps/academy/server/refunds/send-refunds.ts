import type { ActionContext } from "@imhogen/engine/context"
import { notify } from "@imhogen/engine/notifications/notifications"
import { eq, inArray } from "drizzle-orm"

import {
  closingCharges,
  closingRefunds,
  people,
  type ClosingRefund,
} from "@/db/schema"
import { moneyText } from "@/lib/closing-payment"
import { planPath } from "@/lib/plan-page"
import { closingFeePath, PROJECTS_PATH } from "@/lib/project-paths"
import { refundMessages } from "@/lib/refunds"
import { linkTo, sendQueued } from "@/server/email/queued-email"
import { closingRefundSent } from "@/server/email/templates/closing-refund"
import type { PaymentProvider, RefundFound } from "@/server/payments/provider"
import { PaymentProviderError } from "@/server/payments/provider-error"
import { membersOf } from "@/server/plans/workspace-people"
import {
  studentsOn,
  type ProjectPerson,
} from "@/server/projects/project-people"
import { emailAbout, tellPeople } from "@/server/projects/tell-people"

import { refuse } from "./in-finance"
import { recordAnswer } from "./record-refund"

type Sent = {
  refund: ClosingRefund
  reference: string
  currency: string
  payer: ProjectPerson
}

export type RefundTarget =
  | { kind: "project"; project: { id: string; name: string } }
  | { kind: "workspace"; workspace: { id: string; name: string } }

// Asks the provider once. While it does not answer, nobody knows whether the money was
// sent, so the refund stays on its way until the hourly job has looked it up.
async function ask(
  provider: PaymentProvider,
  { refund, reference, currency }: Sent
): Promise<RefundFound> {
  try {
    return await provider.refund({
      chargeReference: reference,
      reference: refund.reference,
      amount: refund.amount,
      currency,
    })
  } catch (error) {
    console.error(
      `Refund ${refund.id} had no answer: ${error instanceof PaymentProviderError ? error.code : "unknown error"}`
    )

    return { state: "waiting" }
  }
}

// One email to each person whose money goes back, with all of it together.
async function emailPayers(
  ctx: ActionContext,
  target: RefundTarget,
  sent: Sent[]
) {
  const memberIds =
    target.kind === "project"
      ? (await studentsOn(ctx.database, target.project.id)).map(({ id }) => id)
      : await membersOf(ctx.database, target.workspace.id)

  const payers = new Map(sent.map(({ payer }) => [payer.id, payer]))

  await sendQueued(
    ctx,
    [...payers.values()].map((payer) => {
      const own = sent.filter((each) => each.payer.id === payer.id)
      const currencies = [...new Set(own.map(({ currency }) => currency))]

      const amount = currencies
        .map((currency) =>
          moneyText(
            own.reduce(
              (sum, each) =>
                each.currency === currency ? sum + each.refund.amount : sum,
              0
            ),
            currency
          )
        )
        .join(" and ")

      const hasAccess = memberIds.includes(payer.id)

      if (target.kind === "project") {
        return emailAbout(
          target.project.id,
          payer,
          "closing_fee_refunded",
          own[0]!.refund.id,
          () =>
            closingRefundSent({
              amount,
              name: payer.name,
              project: target.project.name,
              link: linkTo(
                hasAccess ? closingFeePath(target.project.id) : PROJECTS_PATH
              ),
            })
        )
      }

      return emailAbout(
        undefined,
        payer,
        "plan_refunded",
        own[0]!.refund.id,
        () =>
          closingRefundSent({
            amount,
            name: payer.name,
            project: target.workspace.name,
            forWhat: `the plan of ${target.workspace.name}`,
            link: linkTo(
              hasAccess ? planPath(target.workspace.id) : PROJECTS_PATH
            ),
          })
      )
    })
  )
}

// Sends refunds that are saved, and tells the people they are about. Never inside a
// transaction: it calls the provider. It is refused when the provider refused one, which
// is saved as failed by then. `isWhole` is for a fee or a plan that was refunded whole,
// of which the team has its own line in the bell.
export async function sendRefunds(
  ctx: ActionContext,
  {
    provider,
    target,
    refundIds,
    isWhole = false,
    now,
  }: {
    provider: PaymentProvider
    target: RefundTarget
    refundIds: string[]
    isWhole?: boolean
    now: Date
  }
): Promise<void> {
  const { database, actor } = ctx

  const rows = await database
    .select({
      refund: closingRefunds,
      reference: closingCharges.reference,
      currency: closingCharges.currency,
      payer: { id: people.id, name: people.name, email: people.email },
    })
    .from(closingRefunds)
    .innerJoin(closingCharges, eq(closingCharges.id, closingRefunds.chargeId))
    .innerJoin(people, eq(people.id, closingCharges.personId))
    .where(inArray(closingRefunds.id, refundIds))
    .orderBy(closingRefunds.id)

  const answered = await Promise.all(
    rows.map(async ({ currency, ...row }) => {
      const sent: Sent = { ...row, currency: currency! }

      const state = await recordAnswer(database, {
        refundId: sent.refund.id,
        chargeId: sent.refund.chargeId,
        found: await ask(provider, sent),
        now,
      })

      return { sent, hasFailed: state === "failed" }
    })
  )

  const underWay = answered.flatMap(({ sent, hasFailed }) =>
    hasFailed ? [] : sent
  )

  if (!isWhole) {
    await database.transaction(async (transaction) => {
      for (const { refund, currency, payer } of underWay) {
        if (target.kind === "project") {
          await tellPeople(
            { transaction, actor, projectId: target.project.id },
            {
              to: await studentsOn(transaction, target.project.id),
              kind: "closing_fee_refunded",
              title: `${moneyText(refund.amount, currency)} of the closing fee of ${target.project.name} is on its way back to ${payer.name}`,
              path: closingFeePath(target.project.id),
            }
          )
        } else {
          const recipients = [
            ...new Set([
              ...(await membersOf(transaction, target.workspace.id)),
              payer.id,
            ]),
          ].filter((id) => id !== actor)

          await notify(transaction, {
            personIds: recipients,
            kind: "plan_refunded",
            title: `${moneyText(refund.amount, currency)} paid for ${target.workspace.name} is on its way back to ${payer.name}`,
            path: planPath(target.workspace.id),
          })
        }
      }
    })
  }

  await emailPayers(ctx, target, underWay)

  if (underWay.length < answered.length) {
    throw refuse(refundMessages.notThrough)
  }
}
