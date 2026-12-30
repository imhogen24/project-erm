import type { ActionContext } from "@imhogen/engine/context"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq, sql } from "drizzle-orm"

import { plans, type PlanKey } from "@/db/plans"
import {
  closingCharges,
  closingPayments,
  closingRefunds,
  people,
  workspaces,
} from "@/db/schema"
import type { ClosingChoice, ClosingQuestions } from "@/lib/closing-choice"
import {
  closingFeeMessages,
  CURRENCY,
  feeOf,
  leftOf,
  moneyText,
  paidPart,
  paymentMethodNames,
  paymentStateOf,
  pesewasText,
  purchaseNames,
  tooMuchText,
  type ChargeRow,
  type ClosingFeeState,
  type LastTry,
} from "@/lib/closing-payment"
import type { ShownShares } from "@/lib/closing-shares"
import { isPlanPurchase, passName, passOf } from "@/lib/plan-passes"
import { hasPaidText, paidWith } from "@/lib/paid-design"
import { dayOf } from "@/lib/project-calendar"
import { broughtIn, refundLines, tooMuchLeft } from "@/lib/refunds"
import { projectNotFound } from "@/server/projects/project-errors"
import {
  helpsFromOutside,
  isStudentRole,
} from "@/server/projects/project-people"
import { openProject, type OpenedProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { withRefunds } from "@/server/refunds/refund-rows"
import { voucherOfPayment } from "@/server/vouchers/voucher-uses"
import { planInForce } from "@/server/workspaces/check-limit"
import { closingFeeOf, closingFeeStatus } from "@/server/workspaces/closing-fee"

import { hasLastPhase } from "./assert-owed"
import { closingQuestionsOf } from "./closing-questions"
import { coveredByOf, paidDesignOf } from "./paid-design"
import { belongsTo, type PaymentOwner } from "./payment-owner"
import { countedFor, mayStillPay, paymentOf } from "./payment-rows"
import { readShares } from "./read-shares"

type Reads = "everything" | "fee"

export type ClosingFeeView = {
  state: ClosingFeeState
  // Why nothing is owed, in place of the sums.
  freeOf?: string
  isFor: string
  fee: string
  paid: string
  left: string
  // How much of the fee is paid, from 0 to 1.
  part: number
  settledAt: Date | null
  // Set in place of the sums when no money of this team settled it.
  isCovered: boolean
  // The voucher that settled it, such as "A voucher from Mechanical, KNUST".
  paidWith?: string
  // What went back and when, while no new payment was started since.
  refunded?: string
  // Whether this person may settle it with a voucher now.
  mayUseVoucher: boolean
  // Left out for someone who only sees the fee.
  payments?: ChargeRow[]
  // While the team splits a fee that is not settled.
  shares?: ShownShares
  // This person's own share, while it waits.
  own?: string
  mayStart: boolean
  mayPay: boolean
  // What was chosen, for a leader who may still change it.
  mayChange?: ClosingChoice
  // What the leader is asked when they start or change the payment.
  questions?: ClosingQuestions
  // That a research project has paid for this design, and who may use it.
  paidDesign?: string
  mayUseDesign: boolean
  // How the person's own last try to pay went, while there is something to say.
  lastTry?: LastTry
}

// What a person on the project reads of its closing fee. A supervisor who is not
// confirmed reads nothing.
export async function readsOf(
  database: Reader,
  actor: string,
  { project, roles }: Pick<OpenedProject, "project" | "roles">
): Promise<Reads | undefined> {
  if (
    roles.some(isStudentRole) ||
    (roles.includes("SUP") &&
      (await isConfirmedSupervisor(database, {
        projectId: project.id,
        personId: actor,
      })))
  ) {
    return "everything"
  }

  return roles.some((role) => role === "Observer" || helpsFromOutside(role))
    ? "fee"
    : undefined
}

// Whether the page Closing fee is there for this person: the fee is asked for, the last
// phase has opened, and they may read it. The menu, the page and the last phase's link
// all ask this.
async function openedFor(
  { database, actor }: Pick<ActionContext, "database" | "actor">,
  opened: Pick<OpenedProject, "project" | "roles">
) {
  const answer = await closingFeeOf(database, opened.project.id)

  if (
    answer === "not_asked" ||
    !(await hasLastPhase(database, opened.project))
  ) {
    return undefined
  }

  const reads = await readsOf(database, actor, opened)

  return reads && { answer, reads }
}

// Whether the link to the page shows, and whether the fee is still owed by a project
// that may pay it.
export async function closingFeeLinkOf(
  ctx: Pick<ActionContext, "database" | "actor">,
  opened: Pick<OpenedProject, "project" | "roles">
): Promise<{ isThere: boolean; isOwed: boolean }> {
  const there = await openedFor(ctx, opened)

  return {
    isThere: there !== undefined,
    isOwed: there?.answer === "owed" && mayStillPay(opened.project),
  }
}

async function whyFree(
  database: Reader,
  { workspaceId, plan }: { workspaceId: string; plan?: PlanKey }
): Promise<string> {
  if (plan) {
    return `${plans[plan].name} includes the closing fee.`
  }

  const [workspace] = await database
    .select({
      plan: workspaces.plan,
      planEndsOn: workspaces.planEndsOn,
      ownLimits: workspaces.ownLimits,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))

  // After the final approval no plan is passed, as nothing is asked any more.
  const inForce = planInForce(workspace!)
  const own = workspace!.ownLimits.paysClosingFee

  if (!inForce.limits.paysClosingFee && own !== true) {
    return `${inForce.name} includes the closing fee.`
  }

  return own === false
    ? "No closing fee for this workspace."
    : // Finished on a plan that has ended since.
      closingFeeMessages.nothingOwed
}

// The money that arrived for a project or a workspace, the newest first.
export async function paymentsOf(
  database: Reader,
  owner: PaymentOwner
): Promise<ChargeRow[]> {
  const rows = await database
    .select({
      charge: closingCharges,
      paidBy: people.name,
      bought: closingPayments.bought,
    })
    .from(closingCharges)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingCharges.paymentId)
    )
    .innerJoin(people, eq(people.id, closingCharges.personId))
    .where(and(belongsTo(owner), eq(closingCharges.state, "paid")))
    .orderBy(
      desc(closingCharges.paidAt),
      desc(closingCharges.recordedAt),
      desc(closingCharges.id)
    )

  const charges = await withRefunds(
    database,
    rows.map(({ charge }) => charge)
  )

  return charges.map((charge, place) => {
    const { currency, refunds } = charge
    const tooMuch = tooMuchLeft(charge, refunds)
    const { paidBy, bought } = rows[place]!

    return {
      id: charge.id,
      paidAt: charge.paidAt,
      paidBy,
      ...(isPlanPurchase(bought) && { isFor: passName(passOf(bought)) }),
      method: charge.method ? paymentMethodNames[charge.method] : "-",
      amount: moneyText(broughtIn(charge), currency),
      ...(tooMuch > 0 && {
        tooMuch: tooMuchText(moneyText(tooMuch, currency)),
      }),
      refunds: refundLines(charge, refunds),
      reference: charge.reference,
    }
  })
}

// How a person's own try to pay went, while there is something to say of it.
export async function lastTryOf(
  { database, actor }: Pick<ActionContext, "database" | "actor">,
  { owner, reference }: { owner: PaymentOwner; reference: string }
): Promise<LastTry | undefined> {
  const [charge] = await database
    .select({ state: closingCharges.state })
    .from(closingCharges)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingCharges.paymentId)
    )
    .where(
      and(
        eq(closingCharges.reference, reference),
        eq(closingCharges.personId, actor),
        belongsTo(owner)
      )
    )

  if (!charge || charge.state === "paid") {
    return undefined
  }

  return charge.state === "waiting" ? "waiting" : "not_through"
}

// How the last payment went back, for a project that has none now. Undefined when its
// last one ended in any other way, or it never had one.
async function takenBackOf(
  database: Reader,
  projectId: string
): Promise<string | undefined> {
  const [last] = await database
    .select()
    .from(closingPayments)
    .where(eq(closingPayments.projectId, projectId))
    .orderBy(desc(closingPayments.endedAt), desc(closingPayments.startedAt))
    .limit(1)

  if (!last?.takenBackBy) {
    return undefined
  }

  const day = shownDay(dayOf(last.endedAt!))

  if (last.settledHow === "voucher") {
    return `The voucher from ${await voucherOfPayment(database, last.id)}, ${day}`
  }

  if (last.coveredBy) {
    return `The payment of ${await coveredByOf(database, last.coveredBy)}, ${day}`
  }

  // Only what went back with the whole fee, and not what was too much before.
  const [refunded] = await database
    .select({ amount: sql<number>`sum(${closingRefunds.amount})::int` })
    .from(closingRefunds)
    .innerJoin(closingCharges, eq(closingCharges.id, closingRefunds.chargeId))
    .where(
      and(
        eq(closingCharges.paymentId, last.id),
        eq(closingCharges.currency, CURRENCY),
        eq(closingRefunds.createdAt, last.endedAt!)
      )
    )

  return `${pesewasText(refunded?.amount ?? last.amount)}, ${day}`
}

// The page Closing fee: what the project owes, who paid, and what this person may do.
export async function readClosingFee({
  ctx,
  input: { projectId, reference },
}: {
  ctx: ActionContext
  // The charge the person comes back from, if they do.
  input: { projectId: string; reference?: string }
}): Promise<ClosingFeeView> {
  const { database } = ctx
  const opened = await openProject({ ctx, input: { projectId } })
  const there = await openedFor(ctx, opened)

  if (!there) {
    throw projectNotFound()
  }

  const { answer, reads } = there
  const feeStatus = await closingFeeStatus(database, projectId)
  const payment = await paymentOf(database, projectId)

  const sums = {
    amount: payment?.amount ?? feeOf("project"),
    counted: payment ? await countedFor(database, payment.id) : 0,
  }

  const isOwed = answer === "owed"
  const isClosed = !mayStillPay(opened.project)
  const isFree = (!isOwed || isClosed) && !payment?.settledAt
  const isPayable = isOwed && !isClosed
  const isStudent = opened.roles.some(isStudentRole)

  const mayStart = isPayable && opened.isLeader && !payment

  const mayChange =
    isPayable && opened.isLeader && payment !== undefined && sums.counted === 0

  const questions =
    mayStart || mayChange
      ? await closingQuestionsOf(database, opened.project, payment?.bought)
      : undefined

  const split =
    reads === "everything" && isPayable && payment?.isSplit
      ? await readShares(database, payment, ctx.actor)
      : undefined

  const design =
    reads === "everything" && isPayable
      ? await paidDesignOf(database, opened.project)
      : undefined

  const hasDesign = design !== undefined && design.refused === undefined

  const coveredBy =
    payment?.coveredBy && (await coveredByOf(database, payment.coveredBy))

  const refunded = payment ? undefined : await takenBackOf(database, projectId)

  const voucher =
    payment?.settledHow === "voucher"
      ? await voucherOfPayment(database, payment.id)
      : undefined

  return {
    state: isFree
      ? "nothing"
      : refunded
        ? "refunded"
        : payment?.settledAt
          ? "paid"
          : paymentStateOf(sums),
    ...(isFree && {
      freeOf:
        isClosed && answer !== "nothing_owed"
          ? closingFeeMessages.closedEarly
          : await whyFree(database, {
              workspaceId: opened.details.workspaceId,
              plan: feeStatus.plan,
            }),
    }),
    isFor: coveredBy
      ? paidWith(coveredBy)
      : purchaseNames[payment?.bought ?? "project"],
    isCovered: Boolean(coveredBy) || voucher !== undefined,
    ...(voucher && { paidWith: `A voucher from ${voucher}` }),
    // An observer and a mentor read only the state.
    ...(refunded && reads === "everything" && { refunded }),
    mayUseVoucher: isPayable && opened.isLeader && sums.counted === 0,
    fee: pesewasText(sums.amount),
    paid: pesewasText(sums.counted),
    left: pesewasText(payment?.settledAt ? 0 : leftOf(sums)),
    part: isFree || payment?.settledAt ? 1 : paidPart(sums),
    settledAt: payment?.settledAt ?? null,
    ...(reads === "everything" && {
      payments: await paymentsOf(database, { projectId }),
    }),
    ...split,
    mayStart,
    mayPay: isPayable && isStudent && payment !== undefined,
    ...(questions && { questions }),
    ...(mayChange &&
      questions &&
      Object.keys(questions).length > 0 && {
        mayChange: {
          bought: payment.bought,
          how: payment.isSplit ? "split" : "one",
        },
      }),
    ...(hasDesign && { paidDesign: hasPaidText(design.requestId) }),
    mayUseDesign: hasDesign && opened.isLeader,
    ...(reference !== undefined &&
      isPayable && {
        lastTry: await lastTryOf(ctx, { owner: { projectId }, reference }),
      }),
  }
}
