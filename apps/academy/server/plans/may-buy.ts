import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { workspaces, type Workspace } from "@/db/schema"
import { env } from "@/env"
import {
  isForSale,
  offerOf,
  passOf,
  planOn,
  type Offer,
  type OnPlan,
} from "@/lib/plan-passes"
import { paidPlans, plansOnSale, type PaidPlan } from "@/lib/plan-prices"
import { dayOf } from "@/lib/project-calendar"
import type { PlanPayment } from "@/server/closing-fee/payment-owner"
import { canTakePayments } from "@/server/payments/payment-mode"

// Whether anybody can buy this plan here and now. The live app is the one whose VERCEL_ENV
// is production, as for the payments themselves.
export const isSold = (plan: PaidPlan): boolean =>
  isForSale(plan, {
    takesPayments: canTakePayments(),
    isLive: env.VERCEL_ENV === "production",
    onSale: plansOnSale,
  })

export const soldPlans = (): PaidPlan[] => paidPlans.filter(isSold)

// The plan of a workspace on the day of `now`.
export const planNow = (
  { plan, planEndsOn }: Pick<Workspace, "plan" | "planEndsOn">,
  now: Date
): OnPlan => planOn(dayOf(now), { plan, endsOn: planEndsOn })

// How this workspace can buy the plan now, if it can.
export const offerNow = (
  workspace: Pick<Workspace, "plan" | "planEndsOn">,
  plan: PaidPlan,
  now: Date
): Offer | undefined =>
  isSold(plan) ? offerOf(planNow(workspace, now), plan) : undefined

// Whether a purchase that was started still makes sense for its workspace, so that money
// counts towards it. A plan that is no longer on sale does not take back what was started.
export async function mayStillBuy(
  database: Reader,
  { workspaceId, bought }: Pick<PlanPayment, "workspaceId" | "bought">,
  now: Date
): Promise<boolean> {
  const [workspace] = await database
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))

  return (
    workspace !== undefined &&
    offerOf(planNow(workspace, now), passOf(bought).plan) !== undefined
  )
}
