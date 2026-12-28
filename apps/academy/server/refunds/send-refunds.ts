import type { ActionContext } from "@imhogen/engine/context"
import { inArray, eq } from "drizzle-orm"

import {
  closingCharges,
  closingRefunds,
  people,
  type ClosingRefund,
} from "@/db/schema"
import { moneyText } from "@/lib/closing-payment"
import { closingFeePath, PROJECTS_PATH } from "@/lib/project-paths"
import { refundMessages } from "@/lib/refunds"
import { linkTo, sendQueued } from "@/server/email/queued-email"
import { closingRefundSent } from "@/server/email/templates/closing-refund"
import type { PaymentProvider, RefundFound } from "@/server/payments/provider"
import { PaymentProviderError } from "@/server/payments/provider-error"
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

type Project = { id: string; name: string }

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
async function emailPayers(ctx: ActionContext, project: Project, sent: Sent[]) {
  const team = await studentsOn(ctx.database, project.id)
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

      // Someone who left the team cannot open the project.
      const isOnTeam = team.some(({ id }) => id === payer.id)

      return emailAbout(
        project.id,
        payer,
        "closing_fee_refunded",
        own[0]!.refund.id,
        () =>
          closingRefundSent({
            amount,
            name: payer.name,
            project: project.name,
            link: linkTo(isOnTeam ? closingFeePath(project.id) : PROJECTS_PATH),
          })
      )
    })
  )
}

// Sends refunds that are saved, and tells the people they are about. Never inside a
// transaction: it calls the provider. It is refused when the provider refused one, which
// is saved as failed by then. `isWhole` is for a fee that was refunded whole, of which
// the team has its own line in the bell.
export async function sendRefunds(
  ctx: ActionContext,
  {
    provider,
    project,
    refundIds,
    isWhole = false,
    now,
  }: {
    provider: PaymentProvider
    project: Project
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
        await tellPeople(
          { transaction, actor, projectId: project.id },
          {
            to: await studentsOn(transaction, project.id),
            kind: "closing_fee_refunded",
            title: `${moneyText(refund.amount, currency)} of the closing fee of ${project.name} is on its way back to ${payer.name}`,
            path: closingFeePath(project.id),
          }
        )
      }
    })
  }

  await emailPayers(ctx, project, underWay)

  if (underWay.length < answered.length) {
    throw refuse(refundMessages.notThrough)
  }
}
