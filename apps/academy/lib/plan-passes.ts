import type { PlanPurchase } from "@/db/closing-lists"
import { planKeys, plans, type PlanKey } from "@/db/plans"

import { ghsText } from "./closing-fee"
import { PESEWAS_IN_A_CEDI } from "./closing-payment"
import {
  passLengths,
  planPrices,
  type PaidPlan,
  type PassLength,
  type PlansOnSale,
} from "./plan-prices"
import { plus } from "./project-calendar"

// The rules of a pass, a plan for so many weeks that is paid once. Nothing here reads the
// database or the clock. A day is YYYY-MM-DD in UTC, which is Ghana's time.

export { planKeys, plans, type PlanKey } from "@/db/plans"

export type Pass = { plan: PaidPlan; weeks: PassLength }

const passes: Record<PlanPurchase, Pass> = {
  capstone_pro_16: { plan: "capstone_pro", weeks: 16 },
  capstone_pro_32: { plan: "capstone_pro", weeks: 32 },
  studio_ai_16: { plan: "studio_ai", weeks: 16 },
  studio_ai_32: { plan: "studio_ai", weeks: 32 },
}

export const isPlanPurchase = (bought: string): bought is PlanPurchase =>
  bought in passes

export const passOf = (bought: PlanPurchase): Pass => passes[bought]

export const purchaseOf = ({ plan, weeks }: Pass): PlanPurchase =>
  `${plan}_${weeks}`

// In pesewas.
export const priceOfPass = ({ plan, weeks }: Pass): number =>
  planPrices[plan][weeks] * PESEWAS_IN_A_CEDI

// "Capstone Pro, 16 weeks".
export const passName = ({ plan, weeks }: Pass) =>
  `${plans[plan].name}, ${weeks} weeks`

// "GHS 400 for 16 weeks" and "GHS 700 for 32 weeks". No line ends between GHS and the
// number.
export const priceLines = (plan: PaidPlan) =>
  passLengths.map(
    (weeks) =>
      `${ghsText(planPrices[plan][weeks]).replace(" ", "\u00a0")} for ${weeks} weeks`
  )

export const pricesText = (plan: PaidPlan) => priceLines(plan).join(", ")

// Whether a plan can be bought at all: payments can be taken and, in the live app, it is
// on sale. Anywhere else every plan can be, so that it can be tested.
export const isForSale = (
  plan: PaidPlan,
  {
    takesPayments,
    isLive,
    onSale,
  }: { takesPayments: boolean; isLive: boolean; onSale: PlansOnSale }
): boolean => takesPayments && (!isLive || onSale[plan])

// The plan a workspace is on: its stored one up to and including its last day, and
// Academy Free after that. A last day of null is a plan without one.
export type OnPlan = { plan: PlanKey; endsOn: string | null }

export const planOn = (day: string, stored: OnPlan): OnPlan =>
  stored.plan === "academy_free" ||
  (stored.endsOn !== null && stored.endsOn < day)
    ? { plan: "academy_free", endsOn: null }
    : stored

export type Offer = "buy" | "add_weeks"

// What may be bought by a workspace that is on this plan now. A plan can be made longer or
// changed for a larger one, but never for a smaller one, and one that never ends has
// nothing to buy.
export function offerOf(now: OnPlan, plan: PaidPlan): Offer | undefined {
  if (now.plan === "academy_free") {
    return "buy"
  }

  if (
    now.endsOn === null ||
    planKeys.indexOf(plan) < planKeys.indexOf(now.plan)
  ) {
    return undefined
  }

  return now.plan === plan ? "add_weeks" : "buy"
}

// The last day of a pass that is settled on `day`, by a workspace on `now` that day. The
// same plan goes on after its last day. Any other starts on the day itself, which counts.
export const lastDayOf = (
  { plan, weeks }: Pass,
  { day, now }: { day: string; now: OnPlan }
): string =>
  now.plan === plan && now.endsOn !== null
    ? plus(now.endsOn, weeks * 7)
    : plus(day, weeks * 7 - 1)
