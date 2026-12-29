import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Reader } from "@imhogen/engine/permissions"
import { holdsEveryWord } from "@imhogen/ui/lib/search-options"
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm"
import { z } from "zod"

import { plans } from "@/db/plans"
import {
  closingCharges,
  closingPayments,
  people,
  phaseSubmissions,
  projectDetails,
  projects,
  workspaceLog,
  workspaceMembers,
  workspaces,
  type Workspace,
} from "@/db/schema"
import {
  moneyText,
  paymentMethodNames,
  pesewasText,
} from "@/lib/closing-payment"
import {
  paidWithNames,
  type FinanceState,
  type HistoryLine,
  type OpenedWorkspacePayment,
  type PaymentRow,
  type ShownCharge,
  type ShownPlanPayment,
  type WholeRefund,
} from "@/lib/finance-payments"
import { planAfterRefund } from "@/lib/plan-ending"
import { offerOf, passName, passOf } from "@/lib/plan-passes"
import { dayOf } from "@/lib/project-calendar"
import { routes } from "@/lib/project-routes"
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
  isOfPlan,
  type PlanPayment,
} from "@/server/closing-fee/payment-owner"
import { choiceText } from "@/server/closing-fee/payment-rows"
import { paymentMode } from "@/server/payments/payment-mode"
import { planNow } from "@/server/plans/may-buy"

import { withRefunds, type ChargeWithRefunds } from "./refund-rows"

type PaidCharge = ChargeWithRefunds & { payer: { name: string; email: string } }

type PlanPaymentMoney = PlanPayment & { charges: PaidCharge[] }

type WorkspaceMoney = {
  workspace: Workspace
  owner?: { name: string; email: string }
  // Newest purchase first (startedAt desc, id desc).
  payments: PlanPaymentMoney[]
}

type Sum = { amount: number; currency: string }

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

const isSettled = (payment: PlanPayment) =>
  payment.settledAt !== null && payment.endedAt === null

// Whether money that counted towards this plan purchase may stay with IMHOGEN: settled
// and not refunded, or still open and buyable. An ended (cancelled or refunded) purchase
// keeps nothing, so all unrefunded money of it counts in "To refund".
const keepsPlan = (
  workspace: Workspace,
  payment: PlanPayment,
  now: Date
): boolean => {
  if (payment.endedAt !== null) {
    return false
  }

  if (payment.settledAt !== null) {
    return true
  }

  return offerOf(planNow(workspace, now), passOf(payment.bought).plan) !== undefined
}

const toRefundText = (money: WorkspaceMoney, now: Date) =>
  sumText(
    money.payments.flatMap((payment) =>
      payment.charges.map((charge) => ({
        amount: owedBack(
          charge,
          charge.refunds,
          keepsPlan(money.workspace, payment, now)
        ),
        currency: charge.currency,
      }))
    )
  )

// The purchase whose details represent the workspace in the list: an open one if any,
// otherwise the newest settled unended one, otherwise the newest purchase overall.
function featuredOf(payments: readonly PlanPaymentMoney[]): PlanPaymentMoney {
  const open = payments.find(
    ({ settledAt, endedAt }) => settledAt === null && endedAt === null
  )

  if (open) {
    return open
  }

  const settled = payments
    .filter(({ settledAt, endedAt }) => settledAt !== null && endedAt === null)
    .toSorted(
      (one, other) =>
        other.settledAt!.getTime() - one.settledAt!.getTime() ||
        other.id.localeCompare(one.id)
    )[0]

  return settled ?? payments[0]!
}

function workspaceStateOf(payments: readonly PlanPaymentMoney[]): FinanceState {
  const featured = featuredOf(payments)

  if (featured.endedAt) {
    return featured.takenBackBy ? "refunded" : "ended"
  }

  if (featured.settledAt) {
    return "paid"
  }

  const counted = featured.charges.reduce(
    (sum, each) => sum + countsNow(each),
    0
  )

  return counted > 0 ? "part_paid" : "not_paid"
}

const paidWithText = (payment: PlanPaymentMoney) =>
  payment.settledHow
    ? paidWithNames[payment.settledHow]
    : payment.charges.length > 0
      ? paidWithNames.paid
      : "-"

const lastChangeOf = ({ payments }: WorkspaceMoney) =>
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

async function workspaceMoneyOf(
  database: Reader,
  workspaceId?: string
): Promise<WorkspaceMoney[]> {
  const rows = await database
    .select({
      payment: closingPayments,
      workspace: workspaces,
    })
    .from(closingPayments)
    .innerJoin(workspaces, eq(workspaces.id, closingPayments.workspaceId))
    .where(
      workspaceId
        ? eq(closingPayments.workspaceId, workspaceId)
        : isNotNull(closingPayments.workspaceId)
    )
    .orderBy(desc(closingPayments.startedAt), desc(closingPayments.id))

  if (rows.length === 0) {
    return []
  }

  const workspaceIds = [...new Set(rows.map(({ workspace }) => workspace.id))]

  const [charges, owners] = await Promise.all([
    database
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
          inArray(closingPayments.workspaceId, workspaceIds)
        )
      )
      .orderBy(desc(closingCharges.paidAt), desc(closingCharges.id)),
    database
      .select({
        workspaceId: workspaceMembers.workspaceId,
        name: people.name,
        email: people.email,
      })
      .from(workspaceMembers)
      .innerJoin(people, eq(people.id, workspaceMembers.personId))
      .where(
        and(
          inArray(workspaceMembers.workspaceId, workspaceIds),
          eq(workspaceMembers.role, "owner")
        )
      ),
  ])

  const ownerByWorkspace = new Map(
    owners.map(({ workspaceId: id, name, email }) => [id, { name, email }])
  )

  const payers = new Map(charges.map(({ charge, payer }) => [charge.id, payer]))

  const money = await withRefunds(
    database,
    charges.map(({ charge }) => charge)
  )

  const found = new Map<string, WorkspaceMoney>()

  for (const { payment, workspace } of rows) {
    if (!isOfPlan(payment)) {
      continue
    }

    const known = found.get(workspace.id) ?? {
      workspace,
      owner: ownerByWorkspace.get(workspace.id),
      payments: [],
    }

    known.payments.push({
      ...payment,
      charges: money
        .filter(({ paymentId }) => paymentId === payment.id)
        .map((charge) => ({ ...charge, payer: payers.get(charge.id)! })),
    })
    found.set(workspace.id, known)
  }

  return [...found.values()]
}

export async function listWorkspacePaymentRows(
  database: Reader,
  { search, now }: { search: string; now: Date }
): Promise<{ row: PaymentRow; changedAt: number; id: string }[]> {
  return (await workspaceMoneyOf(database))
    .filter(({ workspace, owner, payments }) =>
      holdsEveryWord(
        [
          workspace.name,
          owner?.name ?? "",
          owner?.email ?? "",
          ...payments.flatMap(({ bought, charges }) => [
            passName(passOf(bought)),
            ...charges.flatMap(({ payer, reference, refunds }) => [
              payer.name,
              payer.email,
              reference,
              ...refunds.flatMap((refund) => [
                refund.reference,
                refund.handReference ?? "",
              ]),
            ]),
          ]),
        ].join(" "),
        search
      )
    )
    .map((money) => {
      const { workspace, payments } = money
      const featured = featuredOf(payments)
      const toRefund = toRefundText(money, now)

      return {
        id: workspace.id,
        changedAt: lastChangeOf(money),
        row: {
          workspaceId: workspace.id,
          title: workspace.name,
          bought: passName(passOf(featured.bought)),
          paidWith: paidWithText(featured),
          fee: pesewasText(featured.amount),
          received: receivedText(featured.charges),
          ...(toRefund && { toRefund }),
          state: workspaceStateOf(payments),
        },
      }
    })
}

// When the last phase of a finished project was submitted, and when it was approved.
type Finished = { submittedAt: Date; approvedAt: Date }

async function finishedProjectsOf(
  database: Reader,
  workspaceId: string
): Promise<Finished[]> {
  const completed = await database
    .select({
      id: projects.id,
      serviceTrack: projects.serviceTrack,
    })
    .from(projects)
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .where(
      and(
        eq(projectDetails.workspaceId, workspaceId),
        eq(projects.status, "completed")
      )
    )

  if (completed.length === 0) {
    return []
  }

  const finished: Finished[] = []

  for (const project of completed) {
    const last = routes[project.serviceTrack].phases.at(-1)!.workbook

    const [approved] = await database
      .select({
        submittedAt: phaseSubmissions.submittedAt,
        decidedAt: phaseSubmissions.decidedAt,
      })
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, project.id),
          eq(phaseSubmissions.workbook, last),
          eq(phaseSubmissions.decision, "approved")
        )
      )
      .orderBy(desc(phaseSubmissions.decidedAt), desc(phaseSubmissions.id))
      .limit(1)

    if (approved?.decidedAt) {
      finished.push({
        submittedAt: approved.submittedAt,
        approvedAt: approved.decidedAt,
      })
    }
  }

  return finished
}

// Whether a project was finished on this plan: from the day it was paid until it was
// refunded or its last day passed. One that was submitted by its last day still counts,
// as the plan covers its closing fee.
function finishedOn(
  {
    settledAt,
    endedAt,
    planEndsOnAfter,
  }: Pick<PlanPayment, "settledAt" | "endedAt" | "planEndsOnAfter">,
  { submittedAt, approvedAt }: Finished
): boolean {
  return (
    settledAt !== null &&
    approvedAt >= settledAt &&
    (endedAt === null || approvedAt <= endedAt) &&
    (planEndsOnAfter === null ||
      dayOf(approvedAt) <= planEndsOnAfter ||
      dayOf(submittedAt) <= planEndsOnAfter)
  )
}

function shownPlanPayment(
  payment: PlanPaymentMoney,
  finished: readonly Finished[]
): ShownPlanPayment {
  const sumOf = (states: readonly string[]) =>
    sumText(
      payment.charges.flatMap(({ currency, refunds }) =>
        refunds.flatMap(({ amount, state }) =>
          states.includes(state) ? { amount, currency } : []
        )
      )
    )

  const planGiven =
    payment.settledAt && payment.planEndsOnAfter
      ? `${shownDay(dayOf(payment.settledAt))} to ${shownDay(payment.planEndsOnAfter)}`
      : "-"

  const planBefore = payment.planBefore
    ? payment.planEndsOnBefore
      ? `${plans[payment.planBefore].name}, until ${shownDay(payment.planEndsOnBefore)}`
      : plans[payment.planBefore].name
    : "-"

  const projectsFinished = payment.settledAt
    ? finished.filter((project) => finishedOn(payment, project)).length
    : null

  return {
    id: payment.id,
    bought: passName(passOf(payment.bought)),
    price: pesewasText(payment.amount),
    received: receivedText(payment.charges),
    refunded: sumOf(["refunded", "by_hand"]) ?? pesewasText(0),
    onItsWay: sumOf(["on_its_way"]),
    planGiven,
    planBefore,
    projectsFinished,
    settledAt: payment.settledAt,
    takenBackAt: payment.takenBackBy ? payment.endedAt : null,
    endedAt: payment.endedAt,
  }
}

function shownWorkspaceCharge(
  charge: PaidCharge,
  payment: PlanPaymentMoney,
  isPractice: boolean
): ShownCharge {
  const text = (amount: number) => moneyText(amount, charge.currency)
  const failed = refundToRetry(charge, charge.refunds)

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

function wholePlanOf(
  payments: readonly PlanPaymentMoney[],
  now: Date
): WholeRefund | undefined {
  const newestSettled = payments
    .filter(isSettled)
    .toSorted(
      (one, other) =>
        other.settledAt!.getTime() - one.settledAt!.getTime() ||
        other.id.localeCompare(one.id)
    )[0]

  if (!newestSettled) {
    return undefined
  }

  const back = newestSettled.charges.filter(
    (charge) => broughtIn(charge) > givenBack(charge.refunds)
  )

  const after = planAfterRefund(dayOf(now), {
    plan: newestSettled.planBefore!,
    endsOn: newestSettled.planEndsOnBefore,
  })

  const planAfter =
    after.plan === "academy_free"
      ? "Academy Free today"
      : after.endsOn
        ? `${plans[after.plan].name} until ${shownDay(after.endsOn)}`
        : plans[after.plan].name

  return {
    kind: "plan",
    paymentId: newestSettled.id,
    pass: passName(passOf(newestSettled.bought)),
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
    planAfter,
  }
}

type Event = Omit<HistoryLine, "who"> & { by: string | null }

async function workspaceHistoryOf(
  database: Reader,
  { workspace, payments }: WorkspaceMoney
): Promise<HistoryLine[]> {
  const logs = await database
    .select()
    .from(workspaceLog)
    .where(
      and(
        eq(workspaceLog.workspaceId, workspace.id),
        inArray(workspaceLog.action, ["purchase_changed", "purchase_cancelled"])
      )
    )
    .orderBy(asc(workspaceLog.createdAt))

  const events: Event[] = []

  for (const payment of payments) {
    const { id, startedBy: by } = payment
    const label = passName(passOf(payment.bought))

    events.push({
      id: `${id}-started`,
      at: payment.startedAt,
      by,
      what: `Purchase started, ${label}, ${choiceText(payment)}`,
    })

    if (payment.settledAt) {
      events.push({
        id: `${id}-settled`,
        at: payment.settledAt,
        by: null,
        what: `Plan settled: ${label}`,
      })
    }

    if (payment.endedAt) {
      if (payment.takenBackBy) {
        events.push({
          id: `${id}-ended`,
          at: payment.endedAt,
          by: payment.takenBackBy,
          what: `Plan refunded: ${label}`,
        })
      } else {
        const cancelledLog = logs.find(
          (log) =>
            log.action === "purchase_cancelled" &&
            log.createdAt.getTime() === payment.endedAt!.getTime()
        )

        events.push({
          id: `${id}-ended`,
          at: payment.endedAt,
          by: cancelledLog?.actorId ?? null,
          what: `Purchase cancelled: ${label}`,
        })
      }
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

  const changedLog = z.object({
    oldValue: z.string(),
    newValue: z.string(),
  })

  for (const log of logs) {
    if (log.action === "purchase_changed") {
      const parsed = changedLog.safeParse(log)

      if (parsed.success) {
        events.push({
          id: log.id,
          at: log.createdAt,
          by: log.actorId,
          what: `Purchase changed from ${parsed.data.oldValue} to ${parsed.data.newValue}`,
        })
      }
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

  return events
    .toReversed()
    .toSorted((one, other) => other.at.getTime() - one.at.getTime())
    .map(({ by, ...event }) => ({
      ...event,
      who: (by && names.get(by)) || "-",
    }))
}

export async function openWorkspacePayment(
  database: Reader,
  { actor, workspaceId, now = new Date() }: {
    actor: string
    workspaceId: string
    now?: Date
  }
): Promise<OpenedWorkspacePayment | undefined> {
  const [money] = await workspaceMoneyOf(database, workspaceId)

  if (!money) {
    return undefined
  }

  const member = await database
    .select({ personId: workspaceMembers.personId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.personId, actor)
      )
    )
    .limit(1)

  const isOwn = member.length > 0
  const isPractice = paymentMode().kind === "practice"
  const finished = await finishedProjectsOf(database, workspaceId)
  const toRefund = toRefundText(money, now)

  return {
    workspaceId,
    title: money.workspace.name,
    state: workspaceStateOf(money.payments),
    ...(toRefund && { toRefund }),
    ...(money.owner && { owner: money.owner }),
    payments: money.payments.map((payment) =>
      shownPlanPayment(payment, finished)
    ),
    charges: money.payments
      .flatMap((payment) =>
        payment.charges.map((charge) =>
          shownWorkspaceCharge(charge, payment, isPractice)
        )
      )
      .toSorted(
        (one, other) =>
          other.paidAt.getTime() - one.paidAt.getTime() ||
          one.id.localeCompare(other.id)
      ),
    history: await workspaceHistoryOf(database, money),
    ...(!isOwn && { whole: wholePlanOf(money.payments, now) }),
    isOwn,
  }
}
