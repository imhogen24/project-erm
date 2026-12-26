import { layout, type RenderedEmail } from "./html"
import {
  SIGN_IN_TO_DECIDE,
  type SupervisorToConfirmData,
} from "./supervisor-to-confirm"

export type SupervisorReminderData = Omit<SupervisorToConfirmData, "reason"> & {
  // How many working days the request has waited.
  days: number
}

// As the bell and the email's subject say it.
export function supervisorReminderTitle(project: string) {
  return `Reminder: confirm a supervisor for ${project}`
}

// Sent to a department or association contact who has not decided yet. They may
// have no account: the email they are known by is how they get in.
export function supervisorReminder(
  data: SupervisorReminderData
): RenderedEmail {
  const { name, email } = data.supervisor

  const lines = [
    `Hello ${data.name},`,
    `${data.askedBy} asked for ${name} (${email}) to supervise ${data.project}. The request has waited ${data.days} working days.`,
    SIGN_IN_TO_DECIDE,
  ]

  return {
    subject: supervisorReminderTitle(data.project),
    text: [...lines, `Open the request: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the request"),
  }
}
