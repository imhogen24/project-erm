import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq } from "drizzle-orm"

import {
  closingCharges,
  closingPayments,
  people,
  workspaces,
} from "@/db/schema"
import type { ClosingChoice, ClosingQuestions } from "@/lib/closing-choice"
import {
  closingFeeMessages,
  CURRENCY,
  feeOf,
  leftOf,
  paymentMethodNames,
  paymentStateOf,
  pesewasText,
  purchaseNames,
  tooMuchText,
  type ChargeRow,
  type ClosingFeeState,
} from "@/lib/closing-payment"
import type { ShownShares } from "@/lib/closing-shares"
import { hasPaidText, paidWith } from "@/lib/paid-design"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import { openProject, type OpenedProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { planInForce } from "@/server/workspaces/check-limit"
import { closingFeeOf } from "@/server/workspaces/closing-fee"

import { hasLastPhase } from "./assert-owed"
import { closingQuestionsOf } from "./closing-questions"
import { coveredByOf, paidDesignOf } from "./paid-design"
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
  settledAt: Date | null
  // Set in place of the sums when another project's payment settled it.
  isCovered: boolean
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
  lastTry?: "waiting" | "not_through"
}

// What a person on the project reads of its closing fee. A supervisor who is not
// confirmed reads nothing.
async function readsOf(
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

  return roles.some((role) => role === "Observer" || role === "Mentor")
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

async function whyFree(database: Reader, workspaceId: string): Promise<string> {
  const [workspace] = await database
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))

  const plan = planInForce(workspace!)

  if (!plan.limits.paysClosingFee) {
    return `${plan.name} includes the closing fee.`
  }

  return workspace!.ownLimits.paysClosingFee === false
    ? "No closing fee for this workspace."
    : // Finished on a plan that has ended since.
      closingFeeMessages.nothingOwed
}

// GHS is written as everywhere else. Any other currency came by mistake.
const moneyText = (amount: number, currency: string) =>
  currency === CURRENCY
    ? pesewasText(amount)
    : `${currency} ${(amount / 100).toFixed(2)}`

async function paymentsOf(
  database: Reader,
  projectId: string
): Promise<ChargeRow[]> {
  const rows = await database
    .select({ charge: closingCharges, paidBy: people.name })
    .from(closingCharges)
    .innerJoin(
      closingPayments,
      eq(closingPayments.id, closingCharges.paymentId)
    )
    .innerJoin(people, eq(people.id, closingCharges.personId))
    .where(
      and(
        eq(closingPayments.projectId, projectId),
        eq(closingCharges.state, "paid")
      )
    )
    .orderBy(
      desc(closingCharges.paidAt),
      desc(closingCharges.recordedAt),
      desc(closingCharges.id)
    )

  return rows.map(({ charge, paidBy }) => {
    // A paid charge has all of these (closing_charges_paid).
    const tooMuch = charge.tooMuch!
    const currency = charge.currency!

    return {
      id: charge.id,
      paidAt: charge.paidAt!,
      paidBy,
      method: charge.method ? paymentMethodNames[charge.method] : "-",
      amount: moneyText(charge.counted! + tooMuch, currency),
      ...(tooMuch > 0 && {
        tooMuch: tooMuchText(moneyText(tooMuch, currency)),
      }),
      reference: charge.reference,
    }
  })
}

async function lastTryOf(
  { database, actor }: Pick<ActionContext, "database" | "actor">,
  { projectId, reference }: { projectId: string; reference: string }
): Promise<ClosingFeeView["lastTry"]> {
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
        eq(closingPayments.projectId, projectId)
      )
    )

  if (!charge || charge.state === "paid") {
    return undefined
  }

  return charge.state === "waiting" ? "waiting" : "not_through"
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

  return {
    state: isFree
      ? "nothing"
      : payment?.settledAt
        ? "paid"
        : paymentStateOf(sums),
    ...(isFree && {
      freeOf:
        isClosed && answer !== "nothing_owed"
          ? closingFeeMessages.closedEarly
          : await whyFree(database, opened.details.workspaceId),
    }),
    isFor: coveredBy
      ? paidWith(coveredBy)
      : purchaseNames[payment?.bought ?? "project"],
    isCovered: Boolean(coveredBy),
    fee: pesewasText(sums.amount),
    paid: pesewasText(sums.counted),
    left: pesewasText(payment?.settledAt ? 0 : leftOf(sums)),
    settledAt: payment?.settledAt ?? null,
    ...(reads === "everything" && {
      payments: await paymentsOf(database, projectId),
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
        lastTry: await lastTryOf(ctx, { projectId, reference }),
      }),
  }
}
