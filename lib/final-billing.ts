import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { ghs } from "@/lib/cost-estimation"

// D11.5, Final Billing Authorization: once the machine is handed over
// (D11.4), the Finance Officer checks the contract value against what has
// been paid and authorizes the final invoice; the Head of Engineering signs
// as Head of Operations.
export const FINAL_BILLING = "D11.5"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

const amount = z.number().optional().catch(undefined)

// The contract value less what has been received, in cedis, or nothing
// until the value is known. `receivedSoFar` is kept by the system.
export function balanceOf(values: JsonObject): string | undefined {
  const value = amount.parse(values.contractValue)
  const received = amount.parse(values.receivedSoFar) ?? 0

  return value === undefined ? undefined : ghs(value - received)
}

// The balance as the sheet shows it while the value is typed. Only a draft
// is given what has been received; a submitted authorization keeps the
// balance it was submitted with.
export function billingCells(values: JsonObject): JsonObject {
  if (amount.parse(values.receivedSoFar) === undefined) {
    return {}
  }

  // Emptied, the value leaves no balance behind.
  return { outstandingBalance: balanceOf(values) ?? "" }
}
