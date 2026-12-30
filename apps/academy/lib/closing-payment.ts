import type { ClosingPurchase, PaymentMethod } from "@/db/closing-lists"

export type { ChargeState } from "@/db/closing-lists"

import { closingFees, ghsText } from "./closing-fee"

// The sums of a closing payment. Everything here is in whole pesewas, the hundredths of
// a cedi, and reads no database.
export const PESEWAS_IN_A_CEDI = 100

export const CURRENCY = "GHS"

export const paymentMethodNames: Record<PaymentMethod, string> = {
  mobile_money: "Mobile Money",
  card: "Card",
}

export const purchaseNames: Record<ClosingPurchase, string> = {
  project: "This project",
  research_with_design: "This project and one linked design project",
}

const priceOf: Record<ClosingPurchase, number> = {
  project: closingFees.project,
  research_with_design: closingFees.researchWithDesign,
}

export const feeOf = (bought: ClosingPurchase): number =>
  priceOf[bought] * PESEWAS_IN_A_CEDI

// "GHS 200", or "GHS 37.50" when there are pesewas.
export const pesewasText = (pesewas: number) =>
  ghsText(pesewas / PESEWAS_IN_A_CEDI)

// GHS is written as everywhere else. Any other currency came by mistake.
export const moneyText = (amount: number, currency: string) =>
  currency === CURRENCY
    ? pesewasText(amount)
    : `${currency} ${(amount / PESEWAS_IN_A_CEDI).toFixed(2)}`

export type Arrival = {
  // Null for a project with no payment that money can count for: it has ended, the
  // project was closed early, or its plan owes no fee now.
  left: number | null
  arrived: number
}

// Money counts up to what is left, and the rest was paid too much.
export function countArrival({ left, arrived }: Arrival) {
  const counted = Math.min(Math.max(left ?? 0, 0), arrived)

  return { counted, tooMuch: arrived - counted }
}

export const leftOf = ({
  amount,
  counted,
}: {
  amount: number
  counted: number
}) => Math.max(amount - counted, 0)

// How much of it is paid, from 0 to 1.
export const paidPart = (payment: { amount: number; counted: number }) =>
  payment.amount === 0 ? 1 : 1 - leftOf(payment) / payment.amount

export type PaymentState = "not_paid" | "part_paid" | "paid"

export function paymentStateOf(payment: {
  amount: number
  counted: number
}): PaymentState {
  if (leftOf(payment) === 0) {
    return "paid"
  }

  return payment.counted > 0 ? "part_paid" : "not_paid"
}

// Refunded: a settled fee was taken back, and no new payment was started since.
export type ClosingFeeState = PaymentState | "nothing" | "refunded"

export const closingFeeStateNames: Record<ClosingFeeState, string> = {
  not_paid: "Not paid",
  part_paid: "Part paid",
  paid: "Paid",
  nothing: "Nothing to pay",
  refunded: "Refunded",
}

export const closingFeeMessages = {
  amountChanged: "The amount left has changed. Check it and pay again.",
  paidAlready: "The closing fee is paid already.",
  notThrough:
    "The payment did not go through. Nothing was taken by Academy. Try again.",
  checking: "We are checking your payment. This page updates when it arrives.",
  notOpened: "The payment page could not be opened. Try again.",
  notStarted: "The Project Lead has not started the payment yet.",
  nothingOwed: "This project owes no closing fee.",
  studentsOnly: "Only a student on the team can pay.",
  noShare: "You have no share left to pay.",
  partPaid: "Part of the fee is paid already, so this cannot change.",
  notChecked: "The earlier payments could not be checked. Try again.",
  noLinkedDesign: "This project cannot start a linked design project.",
  designUsed: "The paid design is already used by another project.",
  noPaidDesign: "No research project has paid for this project.",
  startedAlready:
    "The payment was started already. Reload the page to change it.",
  closedEarly: "This project is closed and owes no closing fee.",
} as const

export const tooMuchText = (tooMuch: string) =>
  `${tooMuch} paid too much. IMHOGEN will refund it.`

// How a person's own last try to pay went, while there is something to say.
export type LastTry = "waiting" | "not_through"

// A row of the box Payments: one charge that brought in money, as people read it.
export type ChargeRow = {
  id: string
  paidAt: Date
  paidBy: string
  // What a workspace bought, such as "Capstone Pro, 16 weeks". A project buys one thing.
  isFor?: string
  method: string
  amount: string
  // Set when it did not count in full and was not refunded.
  tooMuch?: string
  // One line for each refund.
  refunds: string[]
  reference: string
}

// What the buttons of the practice page do.
export const practiceResults = ["pay", "fail", "leave"] as const

export type PracticeResult = (typeof practiceResults)[number]

export const practiceRefundResults = ["arrive", "fail"] as const

export type PracticeRefundResult = (typeof practiceRefundResults)[number]
