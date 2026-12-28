import type {
  ClosingPurchase,
  ClosingSettlement,
  RefundState,
} from "@/db/closing-lists"

// What IMHOGEN's finance staff read of the closing fees that teams paid. This file has no
// database code, so screens can read it.

export const PAYMENTS_PATH = "/finance/payments"

// A project's payment. Every payment it ever had is on the one page.
export const paymentPath = (projectId: string) =>
  `${PAYMENTS_PATH}/${projectId}`

// Takes the focus once a button of the page is gone.
export const PAYMENT_STATE_ID = "payment-state"

// The refunds of one charge, which take the focus once a button among them is gone.
export const refundsId = (chargeId: string) => `refunds-${chargeId}`

export type FinanceState =
  | "not_paid"
  | "part_paid"
  | "paid"
  | "refunded"
  // Ended with the project itself, such as a design that was closed early.
  | "ended"

export const financeStateNames: Record<FinanceState, string> = {
  not_paid: "Not paid",
  part_paid: "Part paid",
  paid: "Paid",
  refunded: "Refunded",
  ended: "Ended",
}

export const boughtNames: Record<ClosingPurchase, string> = {
  project: "One project",
  research_with_design: "Research and one linked design",
}

export const paidWithNames: Record<ClosingSettlement, string> = {
  paid: "Money",
  covered: "Another project's payment",
  voucher: "Voucher",
}

export const paymentFilters = [
  { value: "all", label: "All" },
  { value: "part_paid", label: "Part paid" },
  { value: "paid", label: "Paid" },
  { value: "to_refund", label: "To refund" },
  { value: "refunded", label: "Refunded" },
] as const

export type PaymentFilter = (typeof paymentFilters)[number]["value"]

export type PaymentsQuery = { search: string; state: PaymentFilter }

type Asked = string | string[] | undefined

const first = (value: Asked) => (Array.isArray(value) ? value[0] : value) ?? ""

// The search and the filter as the address has them. An unknown state is All.
export const paymentsQuery = ({
  q,
  state,
}: {
  q?: Asked
  state?: Asked
}): PaymentsQuery => ({
  search: first(q).trim(),
  state:
    paymentFilters.find(({ value }) => value === first(state))?.value ?? "all",
})

// "?q=ama&state=to_refund", or nothing for the whole list.
export function paymentsAddress({ search, state }: PaymentsQuery): string {
  const query = new URLSearchParams({
    ...(search.trim() !== "" && { q: search.trim() }),
    ...(state !== "all" && { state }),
  }).toString()

  return query === "" ? PAYMENTS_PATH : `${PAYMENTS_PATH}?${query}`
}

export type PaymentRow = {
  projectId: string
  requestId: string
  title: string
  bought: string
  paidWith: string
  fee: string
  received: string
  toRefund?: string
  state: FinanceState
}

export type ShownRefund = {
  id: string
  amount: string
  state: RefundState
  at: Date
  // How it was paid back by hand.
  byHand?: string
  mayRetry: boolean
  // Where the practice page of one that is on its way is.
  practiceReference?: string
}

export type ShownCharge = {
  id: string
  paidAt: Date
  payer: { name: string; email: string }
  method: string
  amount: string
  counted: string
  tooMuch: string
  reference: string
  refunds: ShownRefund[]
  // What the button Refund gives, such as "GHS 50".
  mayRefund?: string
}

export type ShownPayment = {
  id: string
  bought: string
  fee: string
  received: string
  refunded?: string
  onItsWay?: string
  settledAt: Date | null
  // When it was taken back.
  takenBackAt: Date | null
  endedAt: Date | null
  paidWith: string
  // With GHS 320: the project that uses the paid design, or null for none yet.
  linkedDesign?: { requestId: string; title: string } | null
}

export type WholeRefund =
  // What goes back, to whom, and the design that owes its own fee again.
  | {
      kind: "money"
      paymentId: string
      amount: string
      payers: string[]
      design?: string
    }
  | { kind: "voucher"; paymentId: string }

export type HistoryLine = { id: string; at: Date; who: string; what: string }

export type OpenedPayment = {
  projectId: string
  requestId: string
  title: string
  state: FinanceState
  toRefund?: string
  group?: string
  leader?: { name: string; email: string }
  // The payment of now, or the last one there was, first.
  payments: ShownPayment[]
  charges: ShownCharge[]
  history: HistoryLine[]
  whole?: WholeRefund
  // Someone on the project decides nothing about its money.
  isOwn: boolean
}
