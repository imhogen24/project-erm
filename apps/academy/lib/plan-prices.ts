import type { PlanKey } from "@/db/plans"

// What a pass costs and which plan is on sale: the only place that says either. IMHOGEN
// agreed to these prices on 28 December 2026. A payment keeps the amount it was started
// with, so a new price changes no purchase that was started before.

export type PaidPlan = Exclude<PlanKey, "academy_free">

export const paidPlans = [
  "capstone_pro",
  "studio_ai",
] as const satisfies readonly PaidPlan[]

// How many weeks a pass can be for.
export const passLengths = [16, 32] as const

export type PassLength = (typeof passLengths)[number]

// In GHS.
export const planPrices: Record<PaidPlan, Record<PassLength, number>> = {
  capstone_pro: { 16: 400, 32: 700 },
  studio_ai: { 16: 800, 32: 1400 },
}

export type PlansOnSale = Record<PaidPlan, boolean>

// Whether the live app sells a plan. The public website always shows all three, and a plan's
// button says "Choose Capstone Pro" once it is on sale. What must be true before one is set
// to true is in docs/DEPLOYMENT/_.md, "Putting a plan on sale".
export const plansOnSale: PlansOnSale = {
  capstone_pro: false,
  studio_ai: false,
}

// How much less a week costs with the longest pass than with the shortest, in percent, and
// whether it is the same for every plan. Nothing when a plan saves nothing. Takes the
// prices, so a test can change them.
export function longPassSaving(prices: typeof planPrices = planPrices) {
  const savings = paidPlans.map(
    (plan) => 100 * (1 - (prices[plan][32] * 16) / (prices[plan][16] * 32))
  )

  const most = Math.max(...savings)

  return Math.min(...savings) > 0
    ? // Never more than it is.
      {
        percent: Math.floor(most * 10 + 1e-6) / 10,
        isForAll: savings.every((each) => Math.abs(each - most) < 1e-6),
      }
    : undefined
}

// The length a visitor sees first: the long one, where it costs less a week.
export const firstLength = (
  prices: typeof planPrices = planPrices
): PassLength => (longPassSaving(prices) ? 32 : 16)
