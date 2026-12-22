import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { ghs } from "@/lib/cost-estimation"

// D10.6, Delivery & Handover Notice: CR confirms the machine was delivered,
// the client has the document package and the files are archived, and
// hands the project to finance; the Logistics Officer and then the PM sign.
export const HANDOVER_NOTICE = "D10.6"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

// The sheet's fixed Receiving Department.
export const RECEIVING_DEPARTMENT = "Client Relations / Finance"

export const VAULT_VERIFIED = "Verified"

export const vaultChecks = [VAULT_VERIFIED, "Not verified"]

// The three checks 2.0 starts on, as the sheet words them; CR may reword
// them. The first is confirmed by D11.1's waybill, shown in its row, and
// the third picks from `vaultChecks`.
export const handoverChecks = [
  "Has the physical machine been dispatched/delivered (D9.8)?",
  "Has the Final Client TDP (D10.3) been transmitted to the client?",
  "Are all native CAD files locked and secured in the Vault (D10.4)?",
]

const amount = z.number().optional().catch(undefined)

// The Final Contract Value less what D3.2 says has cleared, in cedis, or
// nothing until the value is known. `clearedSoFar` is kept by the system.
export function outstandingOf(values: JsonObject): string | undefined {
  const value = amount.parse(values.finalContractValue)
  const cleared = amount.parse(values.clearedSoFar) ?? 0

  return value === undefined ? undefined : ghs(value - cleared)
}

// The balance as the sheet shows it while the value is typed. Only a draft
// is given `clearedSoFar`; a submitted notice keeps the balance it was
// submitted with.
export function handoverCells(values: JsonObject): JsonObject {
  if (amount.parse(values.clearedSoFar) === undefined) {
    return {}
  }

  // Emptied, the value leaves no balance behind.
  return { outstandingBalance: outstandingOf(values) ?? "" }
}
