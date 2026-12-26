import { layout, type RenderedEmail } from "./html"

export type CalendarSentBackData = {
  name: string
  // As the bell says it.
  title: string
  reason: string
  link: string
}

// Sent to the leader when the supervisor sends the calendar back.
export function calendarSentBack(data: CalendarSentBackData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    `Reason: ${data.reason}`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the calendar: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the calendar"),
  }
}
