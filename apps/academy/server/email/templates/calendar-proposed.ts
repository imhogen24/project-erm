import { layout, type RenderedEmail } from "./html"

export type CalendarProposedData = {
  name: string
  leader: string
  project: string
  link: string
}

// Sent to the supervisor when the leader proposes the project's calendar.
export function calendarProposed(data: CalendarProposedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.leader} proposed the calendar of ${data.project}. Agree it, or send it back with what needs changing.`,
  ]

  return {
    subject: `Agree the calendar of ${data.project}`,
    text: [...lines, `Open the calendar: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the calendar"),
  }
}
