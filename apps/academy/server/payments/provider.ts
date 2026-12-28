import type { PaymentMethod } from "@/db/closing-lists"

import { paymentMode, type PaymentMode } from "./payment-mode"
import { createPaystack } from "./paystack"
import { practiceProvider } from "./practice"

export type PageAsked = {
  email: string
  // In pesewas.
  amount: number
  currency: "GHS"
  reference: string
  // The full address the person comes back to, whether they paid or not.
  returnTo: string
}

// What the provider says of a reference.
export type Found =
  | {
      state: "paid"
      // What arrived, in the smallest unit of its currency.
      amount: number
      currency: string
      // Null for a way of paying Academy never asks for.
      method: PaymentMethod | null
      paidAt: Date
    }
  // On its way, such as Mobile Money that waits for approval.
  | { state: "waiting" }
  | { state: "failed"; errorCode: string }
  // Nobody paid on its page yet, or the provider does not know it.
  | { state: "left" }

export type RefundAsked = {
  // The charge the money came with, and Academy's own name for this refund.
  chargeReference: string
  reference: string
  // In the smallest unit of the currency.
  amount: number
  currency: string
}

export type RefundFound =
  | { state: "waiting" }
  | { state: "refunded"; refundedAt: Date }
  // Also one the provider refused to make.
  | { state: "failed"; errorCode: string }

export type PaymentProvider = {
  openPage: (asked: PageAsked) => Promise<{ url: string }>
  lookUp: (reference: string) => Promise<Found>
  // Sends money back to whoever paid it. It throws when nobody knows whether it was
  // sent: never ask again for the same refund then, but look it up.
  refund: (asked: RefundAsked) => Promise<RefundFound>
  // The refunds of a charge that Academy asked for since that moment, by Academy's own
  // names for them.
  lookUpRefunds: (asked: {
    chargeReference: string
    since: Date
  }) => Promise<Map<string, RefundFound>>
}

export function providerOf(mode: PaymentMode): PaymentProvider | undefined {
  if (mode.kind === "paystack") {
    return createPaystack({ key: mode.key })
  }

  return mode.kind === "practice" ? practiceProvider : undefined
}

// Undefined while payments cannot be taken.
export const currentProvider = () => providerOf(paymentMode())
