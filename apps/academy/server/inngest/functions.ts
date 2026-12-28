import { closingChargesRun } from "./closing-charges-run"
import { supervisorReminderRun } from "./supervisor-reminder-run"
import { waitingReminderRun } from "./waiting-reminder-run"

// Every function /api/inngest serves.
export const functions = [
  supervisorReminderRun,
  waitingReminderRun,
  closingChargesRun,
]
