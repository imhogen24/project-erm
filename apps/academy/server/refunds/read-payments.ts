import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { rolesOn, type Reader } from "@imhogen/engine/permissions"
import { holdsEveryWord } from "@imhogen/ui/lib/search-options"
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm"
import { z } from "zod"

import {
  auditLog,
  closingCharges,
  closingPayments,
  people,
  projectDetails,
  projects,
  supervisorGroups,
  voucherUses,
  workspaces,
  type ClosingPayment,
} from "@/db/schema"
import {
  CURRENCY,
  moneyText,
  paymentMethodNames,
  pesewasText,
} from "@/lib/closing-payment"
import {
  boughtNames,
  paidWithNames,
  type FinanceState,
  type HistoryLine,
  type OpenedPayment,
  type PaymentRow,
  type PaymentsQuery,
  type ShownCharge,
  type ShownPayment,
  type WholeRefund,
} from "@/lib/finance-payments"
import { groupShortName } from "@/lib/groups"
import {
  broughtIn,
  countsNow,
  givenBack,
  handPaymentNames,
  mayRefund,
  owedBack,
  refundToRetry,
} from "@/lib/refunds"
import {
  isOfProject,
  type ProjectPayment,
} from "@/server/closing-fee/payment-owner"
import { choiceText, mayStillPay } from "@/server/closing-fee/payment-rows"
import { paymentMode } from "@/server/payments/payment-mode"
import { leaderOf } from "@/server/projects/project-people"
import type { Project } from "@/server/projects/with-project"
import { requireFinance } from "@/server/vouchers/read-vouchers"
import { voucherNotFound } from "@/server/vouchers/voucher-errors"
import { voucherOfPayment } from "@/server/vouchers/voucher-uses"
import { closingFeeStatus } from "@/server/workspaces/closing-fee"

import {
  listWorkspacePaymentRows,
  openWorkspacePayment,
} from "./read-workspace-payments"
import { withRefunds, type ChargeWithRefunds } from "./refund-rows"

type PaidCharge = ChargeWithRefunds & { payer: { name: string; email: string } }

type PaymentMoney = ProjectPayment & { charges: PaidCharge[] }

type ProjectMoney = {
  project: Project
  groupId: string | null
  // A department or an association that is not listed, as the leader typed it.
  groupName: string | null
  // Whether a fee that is not settled is owed now.
  owes: boolean
  // The one in force first, then those that ended, the last one first.
  payments: PaymentMoney[]
}

// Every payment of a closing fee with its money, of one project or of all of them.
async function moneyOf(
  database: Reader,
  projectId?: string
): Promise<ProjectMoney[]> {
  const rows = await database
    .select({
      payment: closingPayments,
      project: projects,
      details: projectDetails,
      workspace: workspaces,
    })
    .from(closingPayments)
    .innerJoin(projects, eq(projects.id, closingPayments.projectId))
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .where(projectId ? eq(closingPayments.projectId, projectId) : undefined)
    .orderBy(desc(closingPayments.startedAt), desc(closingPayments.id))

  const charges = await database
    .select({
      charge: closingCharges,
      payer: { name: people.name, email: people.email },
    })
    .from(closingCharges)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingCharges.paymentId)
    )
    .innerJoin(people, eq(people.id, closingCharges.personId))
    .where(
      and(
        eq(closingCharges.state, "paid"),
        projectId ? eq(closingPayments.projectId, projectId) : undefined
      )
    )
    .orderBy(desc(closingCharges.paidAt), desc(closingCharges.id))

  const payers = new Map(charges.map(({ charge, payer }) => [charge.id, payer]))

  const money = await withRefunds(
    database,
    charges.map(({ charge }) => charge)
  )

  const found = new Map<string, ProjectMoney>()

  for (const { payment, project, details } of rows) {
    // Every row is of a project, which the type does not know.
    if (!isOfProject(payment)) {
      continue
    }

    const known = found.get(project.id) ?? {
      project,
      groupId: details.groupId,
      groupName: details.groupName,
      owes:
        mayStillPay(project) &&
        (await closingFeeStatus(database, project.id)).answer === "owed",
      payments: [],
    }

    known.payments.push({
      ...payment,
      charges: money
        .filter(({ paymentId }) => paymentId === payment.id)
        .map((charge) => ({ ...charge, payer: payers.get(charge.id)! })),
    })
    found.set(project.id, known)
  }

  return [...found.values()].map((each) => ({
    ...each,
    payments: each.payments.toSorted(
      (one, other) =>
        (other.endedAt?.getTime() ?? Infinity) -
          (one.endedAt?.getTime() ?? Infinity) || 0
    ),
  }))
}

const isSettled = ({ settledAt, endedAt }: ClosingPayment) =>
  settledAt !== null && endedAt === null

// Whether what counts towards a payment may stay with IMHOGEN: the fee is settled or
// still owed, and the project was not closed early.
const keeps = ({ project, owes }: ProjectMoney, payment: ClosingPayment) =>
  mayStillPay(project) &&
  payment.endedAt === null &&
  (payment.settledAt !== null || owes)

type Sum = { amount: number; currency: string }

// "GHS 150", or "GHS 150 and USD 10.00" for money that came in another currency by
// mistake. Undefined for nothing.
function sumText(sums: readonly Sum[]): string | undefined {
  const currencies = [...new Set(sums.map(({ currency }) => currency))]

  const texts = currencies.toSorted().flatMap((currency) => {
    const amount = sums.reduce(
      (sum, each) => (each.currency === currency ? sum + each.amount : sum),
      0
    )

    return amount > 0 ? moneyText(amount, currency) : []
  })

  return texts.length > 0 ? texts.join(" and ") : undefined
}

const receivedText = (charges: readonly PaidCharge[]) =>
  sumText(
    charges.map((charge) => ({
      amount: broughtIn(charge),
      currency: charge.currency,
    }))
  ) ?? pesewasText(0)

const toRefundText = (money: ProjectMoney) =>
  sumText(
    money.payments.flatMap((payment) =>
      payment.charges.map((charge) => ({
        amount: owedBack(charge, charge.refunds, keeps(money, payment)),
        currency: charge.currency,
      }))
    )
  )

function stateOf({ project, payments }: ProjectMoney): FinanceState {
  const payment = payments[0]!

  if (payment.endedAt) {
    return payment.takenBackBy ? "refunded" : "ended"
  }

  if (payment.settledAt) {
    return "paid"
  }

  const counted = payment.charges.reduce(
    (sum, each) => sum + countsNow(each),
    0
  )

  return counted > 0 ? "part_paid" : mayStillPay(project) ? "not_paid" : "ended"
}

const paidWithText = (payment: PaymentMoney) =>
  payment.settledHow
    ? paidWithNames[payment.settledHow]
    : payment.charges.length > 0
      ? paidWithNames.paid
      : "-"

const lastChange = ({ payments }: ProjectMoney) =>
  Math.max(
    ...payments.flatMap((payment) =>
      [
        payment.startedAt,
        payment.settledAt,
        payment.endedAt,
        ...payment.charges.flatMap(({ recordedAt, refunds }) => [
          recordedAt,
          ...refunds.flatMap(({ createdAt, finishedAt }) => [
            createdAt,
            finishedAt,
          ]),
        ]),
      ].map((time) => time?.getTime() ?? 0)
    )
  )

// The projects and workspaces that have a payment, the last changed first, for finance
// staff.
export async function listPayments({
  ctx: { database, actor },
  input: { search, state, forWhat = "all" },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Omit<PaymentsQuery, "forWhat"> & {
    forWhat?: PaymentsQuery["forWhat"]
  }
  now?: Date
}): Promise<PaymentRow[]> {
  await requireFinance(database, actor)

  const projectRows: { row: PaymentRow; changedAt: number; id: string }[] =
    forWhat === "plans"
      ? []
      : (await moneyOf(database))
          .filter(({ project, payments }) =>
            holdsEveryWord(
              [
                project.requestId,
                project.name,
                ...payments.flatMap(({ charges }) =>
                  charges.flatMap(({ payer, reference, refunds }) => [
                    payer.name,
                    payer.email,
                    reference,
                    ...refunds.flatMap((refund) => [
                      refund.reference,
                      refund.handReference ?? "",
                    ]),
                  ])
                ),
              ].join(" "),
              search
            )
          )
          .map((money) => {
            const { project, payments } = money
            const payment = payments[0]!
            const toRefund = toRefundText(money)

            return {
              id: project.id,
              changedAt: lastChange(money),
              row: {
                projectId: project.id,
                requestId: project.requestId,
                title: project.name,
                bought: boughtNames[payment.bought],
                paidWith: paidWithText(payment),
                fee: pesewasText(payment.amount),
                received: receivedText(payment.charges),
                ...(toRefund && { toRefund }),
                state: stateOf(money),
              },
            }
          })

  const workspaceRows =
    forWhat === "projects"
      ? []
      : await listWorkspacePaymentRows(database, { search, now })

  return [...projectRows, ...workspaceRows]
    .toSorted(
      (one, other) =>
        other.changedAt - one.changedAt || one.id.localeCompare(other.id)
    )
    .flatMap(({ row }) =>
      state === "all" ||
      (state === "to_refund" ? row.toRefund !== undefined : row.state === state)
        ? [row]
        : []
    )
}

async function designOf(database: Reader, payment: PaymentMoney) {
  const [design] = await database
    .select({ requestId: projects.requestId, title: projects.name })
    .from(closingPayments)
    .innerJoin(projects, eq(projects.id, closingPayments.projectId))
    .where(
      and(
        eq(closingPayments.coveredBy, payment.id),
        isNull(closingPayments.endedAt)
      )
    )

  return design ?? null
}

async function shownPayment(
  database: Reader,
  payment: PaymentMoney
): Promise<ShownPayment> {
  const department =
    payment.settledHow === "voucher"
      ? await voucherOfPayment(database, payment.id)
      : undefined

  const sumOf = (states: readonly string[]) =>
    sumText(
      payment.charges.flatMap(({ currency, refunds }) =>
        refunds.flatMap(({ amount, state }) =>
          states.includes(state) ? { amount, currency } : []
        )
      )
    )

  return {
    id: payment.id,
    bought: boughtNames[payment.bought],
    fee: pesewasText(payment.amount),
    received: receivedText(payment.charges),
    refunded: sumOf(["refunded", "by_hand"]),
    onItsWay: sumOf(["on_its_way"]),
    settledAt: payment.settledAt,
    endedAt: payment.endedAt,
    takenBackAt: payment.takenBackBy ? payment.endedAt : null,
    paidWith: department
      ? `${paidWithNames.voucher} from ${department}`
      : paidWithText(payment),
    ...(payment.bought === "research_with_design" && {
      linkedDesign: await designOf(database, payment),
    }),
  }
}

function shownCharge(
  charge: PaidCharge,
  payment: PaymentMoney,
  isPractice: boolean
): ShownCharge {
  const text = (amount: number) => moneyText(amount, charge.currency)
  const failed = refundToRetry(charge, charge.refunds)

  // One that failed is tried again, so the same money has one button.
  const amount = failed
    ? 0
    : mayRefund(charge, charge.refunds, isSettled(payment))

  return {
    id: charge.id,
    paidAt: charge.paidAt,
    payer: charge.payer,
    method: charge.method ? paymentMethodNames[charge.method] : "-",
    amount: text(broughtIn(charge)),
    counted: text(charge.counted),
    tooMuch: charge.tooMuch > 0 ? text(charge.tooMuch) : "-",
    reference: charge.reference,
    refunds: charge.refunds.map((refund) => ({
      id: refund.id,
      amount: text(refund.amount),
      state: refund.state,
      at: refund.finishedAt ?? refund.createdAt,
      ...(refund.handHow && {
        byHand: `${handPaymentNames[refund.handHow]}, ${refund.handReference}`,
        at: new Date(`${refund.handPaidOn}T00:00:00Z`),
      }),
      mayRetry: refund.id === failed?.id,
      ...(isPractice &&
        refund.state === "on_its_way" && {
          practiceReference: refund.reference,
        }),
    })),
    ...(amount > 0 && { mayRefund: text(amount) }),
  }
}

// Only what the leader changed: a start and an end are events of their own.
const changedChoice = z.object({
  oldValue: z.string().startsWith(CURRENCY),
  newValue: z.string(),
})

type Event = Omit<HistoryLine, "who"> & { by: string | null }

// Everything that was done to the money, from the payments, the charges and the refunds
// themselves, and what the leader changed from the log of the project.
async function historyOf(
  database: Reader,
  { project, payments }: ProjectMoney
): Promise<HistoryLine[]> {
  const uses = await database
    .select()
    .from(voucherUses)
    .where(eq(voucherUses.projectId, project.id))

  const changes = await database
    .select()
    .from(auditLog)
    .where(
      and(
        eq(auditLog.projectId, project.id),
        eq(auditLog.field, "closing_payment")
      )
    )
    .orderBy(asc(auditLog.createdAt))

  const events: Event[] = []

  for (const payment of payments) {
    const { id, startedBy: by } = payment
    const use = uses.find(({ paymentId }) => paymentId === id)

    if (!payment.coveredBy && !use) {
      events.push({
        id: `${id}-started`,
        at: payment.startedAt,
        by,
        what: `Payment started, ${choiceText(payment)}`,
      })
    }

    if (payment.settledAt) {
      events.push({
        id: `${id}-settled`,
        at: payment.settledAt,
        by: payment.settledHow === "paid" ? null : by,
        what: {
          paid: "Fee settled",
          voucher: "Fee settled with a voucher",
          covered: "Fee settled with another project's payment",
        }[payment.settledHow!],
      })
    }

    if (payment.endedAt) {
      const what = !payment.takenBackBy
        ? "Payment ended"
        : use
          ? `Voucher taken back: ${use.takeBackReason}`
          : payment.coveredBy
            ? "The payment that covered it was refunded"
            : "Whole fee refunded"

      events.push({
        what,
        id: `${id}-ended`,
        at: payment.endedAt,
        by: payment.takenBackBy,
      })
    }

    for (const charge of payment.charges) {
      const text = (amount: number) => moneyText(amount, charge.currency)

      events.push({
        id: charge.id,
        at: charge.recordedAt!,
        by: charge.personId,
        what: `Paid ${text(broughtIn(charge))}`,
      })

      for (const refund of charge.refunds) {
        const money = `${text(refund.amount)} to ${charge.payer.name}`

        events.push({
          id: refund.id,
          at: refund.createdAt,
          by: refund.createdBy,
          what: `Refund of ${money}: ${refund.reason}`,
        })

        if (refund.finishedAt) {
          events.push({
            id: `${refund.id}-finished`,
            at: refund.finishedAt,
            by: refund.handBy,
            what: {
              on_its_way: "",
              refunded: `Refund of ${money} arrived`,
              failed: `Refund of ${money} failed`,
              by_hand: `Refund of ${money} paid back by hand`,
            }[refund.state],
          })
        }
      }
    }
  }

  for (const { id, createdAt, actorId, ...values } of changes) {
    const { data } = changedChoice.safeParse(values)

    if (data) {
      events.push({
        id,
        at: createdAt,
        by: actorId,
        what: `Payment changed from ${data.oldValue} to ${data.newValue}`,
      })
    }
  }

  const ids = [...new Set(events.flatMap(({ by }) => by ?? []))]

  const names = new Map(
    (ids.length === 0
      ? []
      : await database
          .select({ id: people.id, name: people.name })
          .from(people)
          .where(inArray(people.id, ids))
    ).map(({ id, name }) => [id, name])
  )

  // As they were pushed is their order at the same moment, so turned round it is the
  // newest first.
  return events
    .toReversed()
    .toSorted((one, other) => other.at.getTime() - one.at.getTime())
    .map(({ by, ...event }) => ({
      ...event,
      who: (by && names.get(by)) || "-",
    }))
}

// It is there while a refund is on its way too: the server then says to wait for it.
function wholeOf(
  payment: PaymentMoney,
  design: ShownPayment["linkedDesign"]
): WholeRefund | undefined {
  if (!isSettled(payment) || payment.settledHow === "covered") {
    return undefined
  }

  if (payment.settledHow === "voucher") {
    return { kind: "voucher", paymentId: payment.id }
  }

  const back = payment.charges.filter(
    (charge) => broughtIn(charge) > givenBack(charge.refunds)
  )

  return {
    kind: "money",
    paymentId: payment.id,
    amount:
      sumText(
        back.map((charge) => ({
          amount: broughtIn(charge) - givenBack(charge.refunds),
          currency: charge.currency,
        }))
      ) ?? pesewasText(0),
    payers: [
      ...new Map(
        back.map(({ personId, payer }) => [personId, payer.name])
      ).values(),
    ],
    ...(design && { design: design.requestId }),
  }
}

// Everything finance staff read of one project's closing fee or one workspace's plans.
export async function openPayment({
  ctx: { database, actor },
  input: { projectId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}): Promise<OpenedPayment> {
  await requireFinance(database, actor)

  // The id comes from the address, so it can be any text.
  if (!isUuid(projectId)) {
    throw voucherNotFound()
  }

  const [money] = await moneyOf(database, projectId)

  if (!money) {
    const workspace = await openWorkspacePayment(database, {
      actor,
      workspaceId: projectId,
      now,
    })

    if (workspace) {
      return workspace
    }

    throw voucherNotFound()
  }

  const { project, groupId, groupName, payments } = money

  const [group] = groupId
    ? await database
        .select()
        .from(supervisorGroups)
        .where(eq(supervisorGroups.id, groupId))
    : []

  // One that ended before any money came says nothing.
  const shown = await Promise.all(
    payments
      .filter(
        ({ charges, settledAt }, place) =>
          place === 0 || charges.length > 0 || settledAt !== null
      )
      .map((payment) => shownPayment(database, payment))
  )

  const department = group ? groupShortName(group) : groupName
  const isOwn = (await rolesOn(database, actor, projectId)).length > 0
  const isPractice = paymentMode().kind === "practice"
  const toRefund = toRefundText(money)
  const leader = await leaderOf(database, projectId)

  return {
    projectId,
    requestId: project.requestId,
    title: project.name,
    state: stateOf(money),
    ...(toRefund && { toRefund }),
    ...(department && { group: department }),
    ...(leader && { leader }),
    payments: shown,
    charges: payments
      .flatMap((payment) =>
        payment.charges.map((charge) =>
          shownCharge(charge, payment, isPractice)
        )
      )
      .toSorted(
        (one, other) =>
          other.paidAt.getTime() - one.paidAt.getTime() ||
          one.id.localeCompare(other.id)
      ),
    history: await historyOf(database, money),
    ...(!isOwn && { whole: wholeOf(payments[0]!, shown[0]!.linkedDesign) }),
    isOwn,
  }
}
