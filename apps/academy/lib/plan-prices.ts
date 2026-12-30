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

// Whether the live app sells a plan. It also decides whether the plan is on the public
// website at all: one that is not on sale is not named there. What must be true before one
// is set to true is in docs/DEPLOYMENT/_.md, "Putting a plan on sale".
export const plansOnSale: PlansOnSale = {
  capstone_pro: false,
  studio_ai: false,
}
