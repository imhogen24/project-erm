import type { ActionContext } from "@imhogen/engine/context"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Reader } from "@imhogen/engine/permissions"

import { and, asc, eq } from "drizzle-orm"

import { plans } from "@/db/plans"
import { closingCharges, people, type Workspace } from "@/db/schema"
import { closingFees, ghsText } from "@/lib/closing-fee"
import {
  leftOf,
  paidPart,
  paymentStateOf,
  pesewasText,
} from "@/lib/closing-payment"
import { planEndNote } from "@/lib/plan-ending"
import {
  lastDayOf,
  passName,
  passOf,
  priceOfPass,
  type OnPlan,
} from "@/lib/plan-passes"
import type { PlanOffer, PlanView, PurchaseView } from "@/lib/plan-page"
import { paidPlans, passLengths, type PaidPlan } from "@/lib/plan-prices"
import { dayOf } from "@/lib/project-calendar"
import type { PlanPayment } from "@/server/closing-fee/payment-owner"
import { countedFor } from "@/server/closing-fee/payment-rows"
import { lastTryOf, paymentsOf } from "@/server/closing-fee/read-closing-fee"
import { readShares } from "@/server/closing-fee/read-shares"
import { projectsInUse } from "@/server/projects/count-projects"
import { limitsOf } from "@/server/workspaces/check-limit"
import { withWorkspace } from "@/server/workspaces/with-workspace"

import { offerNow, planNow, soldPlans } from "./may-buy"
import { openPurchaseOf } from "./purchase-rows"
import { mayStartPurchase, studentsIn } from "./workspace-people"

const usedText = (inUse: number, most: number | null, holder: string) =>
  most === null
    ? `${inUse}`
    : inUse > most
      ? `${inUse}, ${holder} allows ${most}`
      : `${inUse} of ${most}`

async function countedPayersOf(
  database: Reader,
  paymentId: string
): Promise<string[]> {
  const rows = await database
    .select({
      personId: closingCharges.personId,
      name: people.name,
      counted: closingCharges.counted,
      countedBack: closingCharges.countedBack,
    })
    .from(closingCharges)
    .innerJoin(people, eq(people.id, closingCharges.personId))
    .where(
      and(
        eq(closingCharges.paymentId, paymentId),
        eq(closingCharges.state, "paid")
      )
    )
    .orderBy(asc(closingCharges.paidAt), asc(closingCharges.id))

  const seen = new Map<string, string>()

  for (const row of rows) {
    if ((row.counted ?? 0) - row.countedBack > 0) {
      seen.set(row.personId, row.name)
    }
  }

  return [...seen.values()]
}

function offerOfPlan(plan: PaidPlan, now: OnPlan, day: string): PlanOffer {
  return {
    plan,
    name: plans[plan].name,
    lengths: passLengths.map((weeks) => ({
      weeks,
      price: priceOfPass({ plan, weeks }),
      until: shownDay(lastDayOf({ plan, weeks }, { day, now })),
    })),
    ...(now.plan !== "academy_free" &&
      now.plan !== plan &&
      now.endsOn !== null && {
        losing: `${plans[now.plan].name} ends when this is paid. Its days until ${shownDay(now.endsOn)} are not paid back.`,
      }),
  }
}

async function readPurchase(
  database: Reader,
  payment: PlanPayment,
  {
    actor,
    workspace,
    mayStart,
    now,
  }: { actor: string; workspace: Workspace; mayStart: boolean; now: Date }
): Promise<PurchaseView> {
  const counted = await countedFor(database, payment.id)
  const sums = { amount: payment.amount, counted }
  const pass = passOf(payment.bought)
  const mayPay = offerNow(workspace, pass.plan, now) !== undefined

  return {
    id: payment.id,
    plan: pass.plan,
    isFor: passName(pass),
    state: paymentStateOf(sums) === "not_paid" ? "not_paid" : "part_paid",
    price: pesewasText(payment.amount),
    paid: pesewasText(counted),
    left: pesewasText(leftOf(sums)),
    part: paidPart(sums),
    ...(payment.isSplit && (await readShares(database, payment, actor))),
    mayPay,
    ...(mayStart &&
      mayPay &&
      counted === 0 && {
        mayChange: {
          weeks: `${pass.weeks}`,
          how: payment.isSplit ? "split" : "one",
        },
      }),
    ...(mayStart && {
      mayCancel: {
        payers: counted > 0 ? await countedPayersOf(database, payment.id) : [],
        ...(counted > 0 && { paid: pesewasText(counted) }),
      },
    }),
  }
}

// The page Plan: what the workspace is on, what it is buying, what arrived, and what this
// member may do.
export async function readPlan({
  ctx,
  input: { workspaceId, reference },
  now = new Date(),
}: {
  ctx: ActionContext
  // The charge the person comes back from, if they do.
  input: { workspaceId: string; reference?: string }
  now?: Date
}): Promise<PlanView> {
  const { database, actor } = ctx

  const { workspace, role } = await withWorkspace({
    ctx,
    input: { workspaceId },
  })

  const onPlan = planNow(workspace, now)
  const limits = limitsOf(workspace)

  const endNote = planEndNote(dayOf(now), {
    plan: workspace.plan,
    endsOn: workspace.planEndsOn,
  })

  const projectHolder =
    workspace.ownLimits.activeProjects === undefined
      ? plans[onPlan.plan].name
      : "This workspace"

  const mayStart = await mayStartPurchase(database, {
    workspaceId,
    role,
    personId: actor,
  })

  const payment = await openPurchaseOf(database, workspaceId)

  const purchase =
    payment &&
    (await readPurchase(database, payment, { actor, workspace, mayStart, now }))

  // While a purchase waits, another plan can take its place until money has counted. Its
  // own plan is changed with Change.
  const isFree = !payment || (await countedFor(database, payment.id)) === 0
  const students = (await studentsIn(database, workspaceId)).length

  return {
    inForce: onPlan.plan,
    ...(onPlan.plan !== "academy_free" && {
      until: onPlan.endsOn === null ? "No end date" : shownDay(onPlan.endsOn),
    }),
    ...(endNote && { endNote }),
    activeProjects: usedText(
      await projectsInUse(database, workspace),
      limits.activeProjects,
      projectHolder
    ),
    closingFee: limits.paysClosingFee
      ? `${ghsText(closingFees.project)} for each project`
      : "Included",
    sold: soldPlans(),
    offers: mayStart
      ? paidPlans.flatMap((plan) => {
          const how = offerNow(workspace, plan, now)

          return how && isFree
            ? [{ how, offer: offerOfPlan(plan, onPlan, dayOf(now)) }]
            : []
        })
      : [],
    ...(students > 1 && { students }),
    ...(purchase && { purchase }),
    payments: await paymentsOf(database, { workspaceId }),
    ...(reference !== undefined &&
      purchase && {
        lastTry: await lastTryOf(ctx, { owner: { workspaceId }, reference }),
      }),
  }
}
