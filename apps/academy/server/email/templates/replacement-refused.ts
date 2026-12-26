import { layout, type RenderedEmail } from "./html"

export type ReplacementRefusedData = {
  name: string
  // As the bell says it.
  title: string
  // Written for the team.
  reason: string
  link: string
}

// Sent to the leader when the contact or IMHOGEN refuses the team's request.
export function replacementRefused(
  data: ReplacementRefusedData
): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    `Reason: ${data.reason}`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the team: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the team"),
  }
}
