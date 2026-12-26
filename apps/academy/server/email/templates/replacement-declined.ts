import { layout, type RenderedEmail } from "./html"

export type ReplacementDeclinedData = {
  name: string
  // As the bell says it.
  title: string
  link: string
}

// Sent to the contact or IMHOGEN's staff member who chose a supervisor, when
// that person declines.
export function replacementDeclined(
  data: ReplacementDeclinedData
): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. Choose someone else to supervise the project.`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the teams: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the teams"),
  }
}
