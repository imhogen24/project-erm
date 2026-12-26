// Academy's engine setup, before anything that uses the engine.
import "@/lib/tools"

import type { Transport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import { getDatabase } from "@/server/database"
import { followUpWaits } from "@/server/supervisors/follow-up-waits"

import { inngest } from "./client"

export type WaitingReminderRunOptions = {
  database: () => Database
  transport?: Transport
  // The time the run works with, so a test can choose it.
  now?: () => Date
}

// Every hour, reminds a supervisor of a phase that waits, a contact of a
// replacement and a chosen new supervisor of their invitation, and moves on what
// waited too long. A run that throws is retried three times, and one still going
// makes the next wait. An item that fails is reported by its id, does not fail the
// run, and is tried again the next hour.
export function createWaitingReminderRun({
  database,
  transport,
  now = () => new Date(),
}: WaitingReminderRunOptions) {
  return inngest.createFunction(
    {
      id: "waiting-reminder-run",
      name: "Remind about phases and replacements that wait",
      triggers: [{ cron: "0 * * * *" }],
      retries: 3,
      concurrency: { limit: 1 },
    },
    async () => {
      try {
        return await followUpWaits({
          ctx: { database: database(), transport },
          now: now(),
        })
      } catch {
        // The error may quote a person's details, so none of it is kept.
        throw new Error("The waiting reminders failed")
      }
    }
  )
}

export const waitingReminderRun = createWaitingReminderRun({
  database: getDatabase,
})
