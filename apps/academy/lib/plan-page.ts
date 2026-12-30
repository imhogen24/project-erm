import { z } from "zod"

import type { PlanKey } from "@/db/plans"
import { payingWays } from "@/lib/closing-choice"
import type { ChargeRow, LastTry, PaymentState } from "@/lib/closing-payment"
import type { ShownShares } from "@/lib/closing-shares"
import type { PlanEndNote } from "@/lib/plan-ending"
import type { Offer } from "@/lib/plan-passes"
import {
  passLengths,
  paidPlans,
  type PaidPlan,
  type PassLength,
} from "@/lib/plan-prices"
import { workspacePath } from "@/lib/workspace-path"

// What the page Plan, its dialog and its server functions share.

// The plan whose dialog is open when the page opens, or how a try to pay went.
export const planPath = (
  workspaceId: string,
  { buy, charge }: { buy?: PaidPlan; charge?: string } = {}
) => {
  const query = buy
    ? `?buy=${buy}`
    : charge
      ? `?charge=${encodeURIComponent(charge)}`
      : ""

  return `${workspacePath(workspaceId)}/plan${query}`
}

// Where a person comes back to from the payment page.
export const planChargePath = (workspaceId: string, reference: string) =>
  `${planPath(workspaceId)}/charges/${encodeURIComponent(reference)}`

// Takes the focus once a purchase is cancelled and its box goes.
export const PLAN_BOX_ID = "plan-box"

export const planMessages = {
  chooseOne: "Choose one.",
  partPaid: "Part of the price is paid already, so this cannot change.",
  paidAlready: "This plan is paid already.",
  cancelledAlready: "This purchase was cancelled already.",
  startedAlready: "A purchase was started already.",
  cannotBuy: "This plan cannot be bought now.",
  mayNotStart: "Only the workspace's owner or a Project Lead can do this.",
} as const

const lengthTexts = passLengths.map(String)

// The dialog that buys a plan. The form and the server check it with the same rules, and
// it holds no amount.
export const planChoice = z.object({
  weeks: z
    .string(planMessages.chooseOne)
    .refine((weeks) => lengthTexts.includes(weeks), planMessages.chooseOne),
  how: z.enum(payingWays, { error: planMessages.chooseOne }),
})

export type PlanChoice = z.infer<typeof planChoice>

export const lengthOf = (weeks: string): PassLength =>
  passLengths.find((each) => `${each}` === weeks)!

// A plan somebody names in an address or a form. Anything that cannot be bought, or that
// is given twice, is ignored.
export const paidPlanFrom = (
  plan: string | string[] | undefined
): PaidPlan | undefined => paidPlans.find((each) => each === plan)

// What the dialog of one plan offers.
export type PlanOffer = {
  plan: PaidPlan
  name: string
  lengths: {
    weeks: PassLength
    // In pesewas.
    price: number
    // The last day if it were paid today, such as "25 Apr 2027".
    until: string
  }[]
  // What is lost of the plan in force.
  losing?: string
}

export type PurchaseView = {
  id: string
  plan: PaidPlan
  isFor: string
  state: Exclude<PaymentState, "paid">
  price: string
  paid: string
  left: string
  // How much of the price is paid, from 0 to 1.
  part: number
  shares?: ShownShares
  // This person's own share, while it waits.
  own?: string
  // Whether money can still be paid towards it.
  mayPay: boolean
  // What was chosen, for someone who may still change it.
  mayChange?: PlanChoice
  // Present for whoever may cancel the purchase while it is not settled.
  mayCancel?: {
    // Names of distinct people whose money counted towards this purchase.
    payers: string[]
    // Total counted so far, when > 0.
    paid?: string
  }
}

export type PlanView = {
  inForce: PlanKey
  // Undefined on Academy Free.
  until?: string
  // Shown from 14 days before the last day, and after it until a new plan is bought.
  endNote?: PlanEndNote
  activeProjects: string
  closingFee: string
  // The plans that can be bought here and now, whoever reads the page.
  sold: PaidPlan[]
  // What this person may buy, and with which button.
  offers: { how: Offer; offer: PlanOffer }[]
  // How many students there are to split a price, when there are two or more.
  students?: number
  purchase?: PurchaseView
  payments: ChargeRow[]
  lastTry?: LastTry
}
