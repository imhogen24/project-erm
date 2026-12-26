import { layout, type RenderedEmail } from "./html"

export type PhaseReminderData = {
  name: string
  // As the bell says it, such as "P1 of … has waited 2 working days".
  title: string
  link: string
}

// Sent to the supervisor when a phase has waited for them.
export function phaseReminder(data: PhaseReminderData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. Approve it, or send it back with what needs changing.`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the phase: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the phase"),
  }
}
