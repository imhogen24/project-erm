// Academy's engine setup, before anything that uses the engine.
import "@/lib/tools"

import type { Transport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import { getDatabase } from "@/server/database"
import { followUpRequests } from "@/server/supervisors/follow-up-requests"

import { inngest } from "./client"

export type SupervisorReminderRunOptions = {
  database: () => Database
  transport?: Transport
  // The time the run works with, so a test can choose it.
  now?: () => Date
}

// Every hour, reminds the contacts who have not decided a supervisor request,
// and moves one that waited too long to IMHOGEN. A run that throws is retried
// three times, and one still going makes the next wait. A request that fails is
// reported by its id, does not fail the run, and is tried again the next hour.
export function createSupervisorReminderRun({
  database,
  transport,
  now = () => new Date(),
}: SupervisorReminderRunOptions) {
  return inngest.createFunction(
    {
      id: "supervisor-reminder-run",
      name: "Remind contacts about supervisors to confirm",
      triggers: [{ cron: "0 * * * *" }],
      retries: 3,
      concurrency: { limit: 1 },
    },
    async () => {
      try {
        return await followUpRequests({
          ctx: { database: database(), transport },
          now: now(),
        })
      } catch {
        // The error may quote a person's details, so none of it is kept.
        throw new Error("The supervisor reminders failed")
      }
    }
  )
}

export const supervisorReminderRun = createSupervisorReminderRun({
  database: getDatabase,
})
