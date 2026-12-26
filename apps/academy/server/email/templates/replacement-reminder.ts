import { layout, type RenderedEmail } from "./html"
import { SIGN_IN_TO_DECIDE } from "./supervisor-to-confirm"

export type ReplacementReminderData = {
  name: string
  // As the bell says it.
  title: string
  days: number
  link: string
}

// Sent to a department or association contact who has not decided about a replacement
// yet. They may have no account: the email they are known by is how they get in.
export function replacementReminder(
  data: ReplacementReminderData
): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. It has waited ${data.days} working days.`,
    SIGN_IN_TO_DECIDE,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the waiting list: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the waiting list"),
  }
}
