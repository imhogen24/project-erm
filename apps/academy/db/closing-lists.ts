// The lists behind a closing payment. Screens and the database read the same lists, so
// this file has no database code.

// What a project's payment can be for, and how one was settled. A payment keeps the amount
// it was started with, so a later price changes nothing about it.
export const closingPurchases = ["project", "research_with_design"] as const

export type ClosingPurchase = (typeof closingPurchases)[number]

// The plans a workspace can buy, each for so many weeks (lib/plan-prices.ts).
export const planPurchases = [
  "capstone_pro_16",
  "capstone_pro_32",
  "studio_ai_16",
  "studio_ai_32",
] as const

export type PlanPurchase = (typeof planPurchases)[number]

// Everything a payment can be for: a project's closing, or a workspace's plan.
export const allPurchases = [...closingPurchases, ...planPurchases] as const

// A covered one was paid by the research project its own was started from. A department
// had paid for the one that used its voucher.
export const closingSettlements = ["paid", "covered", "voucher"] as const

export type ClosingSettlement = (typeof closingSettlements)[number]

// Where one try to pay stands. An open one has its payment page and no answer yet, or
// was left. A waiting one is on its way, such as Mobile Money that waits for approval.
// Only a paid one is final: money may still arrive for a failed or an expired one.
export const chargeStates = [
  "open",
  "waiting",
  "failed",
  "expired",
  "paid",
] as const

export type ChargeState = (typeof chargeStates)[number]

export const paymentMethods = ["mobile_money", "card"] as const

export type PaymentMethod = (typeof paymentMethods)[number]

// Where money that goes back stands. A failed refund never arrived; finance staff can try
// again, which makes a new one, or pay it back by hand outside Academy.
export const refundStates = [
  "on_its_way",
  "refunded",
  "failed",
  "by_hand",
] as const

export type RefundState = (typeof refundStates)[number]

export const handPayments = ["mobile_money", "bank_transfer", "cash"] as const

export type HandPayment = (typeof handPayments)[number]

// Which message was sent about a paid plan ending: 14 to 4 days before, 3 to 0 days
// before, and 1 to 7 days after.
export const planNoticeKinds = ["first", "second", "ended"] as const

export type PlanNoticeKind = (typeof planNoticeKinds)[number]
