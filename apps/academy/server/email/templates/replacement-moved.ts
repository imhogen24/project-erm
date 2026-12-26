import { layout, type RenderedEmail } from "./html"

export type ReplacementMovedData = {
  name: string
  // As the bell says it.
  title: string
  // Why it came to IMHOGEN.
  whyHere: string
  link: string
}

// Sent to IMHOGEN's staff when no contact decided about a replacement in time, or none
// may.
export function replacementMoved(data: ReplacementMovedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    `It came to IMHOGEN because: ${data.whyHere}.`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the waiting list: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the waiting list"),
  }
}
