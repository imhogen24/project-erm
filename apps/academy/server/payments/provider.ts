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

export type PaymentProvider = {
  openPage: (asked: PageAsked) => Promise<{ url: string }>
  lookUp: (reference: string) => Promise<Found>
}

export function providerOf(mode: PaymentMode): PaymentProvider | undefined {
  if (mode.kind === "paystack") {
    return createPaystack({ key: mode.key })
  }

  return mode.kind === "practice" ? practiceProvider : undefined
}

// Undefined while payments cannot be taken.
export const currentProvider = () => providerOf(paymentMode())
