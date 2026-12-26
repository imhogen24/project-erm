import { layout, type RenderedEmail } from "./html"

export type ChangeRequestedData = {
  name: string
  // As the bell says it.
  title: string
  reason: string
  link: string
}

// Sent to the supervisor when a student asks to change an approved phase.
export function changeRequested(data: ChangeRequestedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    `What needs to change: ${data.reason}`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the phase: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the phase"),
  }
}
