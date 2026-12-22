import { layout, placeholder, type RenderedEmail } from "./html"

export type SubmitAnnouncedData = {
  recordTitle: string
  message: string
  link: string
}

// Sent to the roles a tool names as its record is submitted, such as the PM
// when D8.1 reports a breakdown or shortage that held up the shift.
export function submitAnnounced(data: SubmitAnnouncedData): RenderedEmail {
  const lines = [
    `${placeholder}: ${data.message}.`,
    `Submitted: ${data.recordTitle}`,
  ]

  return {
    subject: `[${placeholder}] Submitted: ${data.recordTitle}`,
    text: [...lines, `Open it: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link),
  }
}
