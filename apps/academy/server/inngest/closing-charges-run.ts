import type { Database } from "@/db"
import { askAboutCharges } from "@/server/closing-fee/ask-about-charges"
import { getDatabase } from "@/server/database"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"

import { inngest } from "./client"

export type ClosingChargesRunOptions = {
  database: () => Database
  provider: () => PaymentProvider | undefined
  // The time the run works with, so a test can choose it.
  now?: () => Date
}

// Every hour, asks the payment provider about the charges nobody told Academy the end
// of. A run that throws is retried three times, and one still going makes the next
// wait. A charge that fails is reported by its id, and asked about again the next hour.
export function createClosingChargesRun({
  database,
  provider,
  now = () => new Date(),
}: ClosingChargesRunOptions) {
  return inngest.createFunction(
    {
      id: "closing-charges-run",
      name: "Ask about closing fee payments that did not finish",
      triggers: [{ cron: "30 * * * *" }],
      retries: 3,
      concurrency: { limit: 1 },
    },
    async () => {
      try {
        return await askAboutCharges({
          database: database(),
          provider: provider(),
          now: now(),
        })
      } catch {
        // The error may quote a person's details, so none of it is kept.
        throw new Error("Asking about closing fee payments failed")
      }
    }
  )
}

export const closingChargesRun = createClosingChargesRun({
  database: getDatabase,
  provider: currentProvider,
})
