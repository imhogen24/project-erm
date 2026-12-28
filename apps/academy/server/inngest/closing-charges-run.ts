import type { Transport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import { askAboutCharges } from "@/server/closing-fee/ask-about-charges"
import { remindShares } from "@/server/closing-fee/remind-shares"
import { getDatabase } from "@/server/database"
import {
  currentProvider,
  type PaymentProvider,
} from "@/server/payments/provider"
import { notifyEndingPlans } from "@/server/plans/notify-ending"
import { askAboutRefunds } from "@/server/refunds/record-refund"

import { inngest } from "./client"

export type ClosingChargesRunOptions = {
  database: () => Database
  provider: () => PaymentProvider | undefined
  transport?: Transport
  // The time the run works with, so a test can choose it.
  now?: () => Date
}

// Every hour, asks the payment provider about the charges nobody told Academy the end
// of, and then reminds each student whose share still waits, once. A run that throws is
// retried three times, and one still going makes the next wait. A charge or a reminder
// that fails is reported by its id, and tried again the next hour.
export function createClosingChargesRun({
  database,
  provider,
  transport,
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
        const at = { now: now() }

        const asked = await askAboutCharges({
          ...at,
          database: database(),
          provider: provider(),
        })

        const { failed: refundsNotAsked, ...refunds } = await askAboutRefunds({
          ...at,
          database: database(),
          provider: provider(),
        })

        // After the charges, so nobody who has paid is reminded.
        const { reminded, failed } = await remindShares({
          ...at,
          ctx: { database: database(), transport },
        })

        // Also runs while no payments can be taken.
        const { planNotices, failed: planNoticesFailed } =
          await notifyEndingPlans({
            ...at,
            ctx: { database: database(), transport },
          })

        return {
          ...asked,
          ...refunds,
          reminded,
          planNotices,
          failed: [
            ...asked.failed,
            ...refundsNotAsked,
            ...failed,
            ...planNoticesFailed,
          ],
        }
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
