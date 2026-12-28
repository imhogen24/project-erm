import { practicePaymentPath } from "@/lib/project-paths"

import type { Found, PaymentProvider, RefundFound } from "./provider"

// What was pressed on each practice page, by the reference. It is kept in memory, one
// list for the whole server, as the pages and the actions of a built app each load a
// copy of this file. After a restart nobody pressed anything.
// SAFETY: the properties added are optional, and only this file sets them.
const kept = globalThis as typeof globalThis & {
  practicePayments?: Map<string, Found>
  // By the reference of the charge, then by that of the refund.
  practiceRefunds?: Map<string, Map<string, RefundFound>>
}

const answers = (kept.practicePayments ??= new Map())

const refunds = (kept.practiceRefunds ??= new Map())

// Stands in for Paystack where no key is set and NODE_ENV is not production
// (payment-mode.ts). No money moves and nothing leaves the server.
export const practiceProvider: PaymentProvider = {
  openPage: ({ reference }) =>
    Promise.resolve({ url: practicePaymentPath(reference) }),
  lookUp: (reference) =>
    Promise.resolve(answers.get(reference) ?? { state: "left" }),
  refund({ chargeReference, reference }) {
    answerPracticeRefund(chargeReference, reference, { state: "waiting" })

    return Promise.resolve({ state: "waiting" })
  },
  lookUpRefunds: ({ chargeReference }) =>
    Promise.resolve(new Map(refunds.get(chargeReference))),
}

export const answerPractice = (reference: string, found: Found) => {
  answers.set(reference, found)
}

export function answerPracticeRefund(
  chargeReference: string,
  reference: string,
  found: RefundFound
) {
  const ofCharge =
    refunds.get(chargeReference) ?? new Map<string, RefundFound>()

  refunds.set(chargeReference, ofCharge.set(reference, found))
}
