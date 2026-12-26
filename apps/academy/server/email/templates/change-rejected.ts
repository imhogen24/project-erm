import { layout, type RenderedEmail } from "./html"

export type ChangeRejectedData = {
  name: string
  // As the bell says it.
  title: string
  reason: string
  link: string
}

// Sent to the leader when the supervisor rejects a change to a phase.
export function changeRejected(data: ChangeRejectedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    `Reason: ${data.reason}`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the phase: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the phase"),
  }
}
