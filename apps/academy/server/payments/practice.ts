import { practicePaymentPath } from "@/lib/project-paths"

import type { Found, PaymentProvider } from "./provider"

// What was pressed on each practice page, by the reference. It is kept in memory, one
// list for the whole server, as the pages and the actions of a built app each load a
// copy of this file. After a restart nobody pressed anything.
// SAFETY: the one property added is optional, and only this file sets it.
const kept = globalThis as typeof globalThis & {
  practicePayments?: Map<string, Found>
}

const answers = (kept.practicePayments ??= new Map())

// Stands in for Paystack where no key is set and NODE_ENV is not production
// (payment-mode.ts). No money moves and nothing leaves the server.
export const practiceProvider: PaymentProvider = {
  openPage: ({ reference }) =>
    Promise.resolve({ url: practicePaymentPath(reference) }),
  lookUp: (reference) =>
    Promise.resolve(answers.get(reference) ?? { state: "left" }),
}

export const answerPractice = (reference: string, found: Found) => {
  answers.set(reference, found)
}
