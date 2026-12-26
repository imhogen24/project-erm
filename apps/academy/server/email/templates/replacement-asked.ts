import { layout, type RenderedEmail } from "./html"
import { SIGN_IN_TO_DECIDE } from "./supervisor-to-confirm"

export type ReplacementAskedData = {
  name: string
  // As the bell says it.
  title: string
  // The reason picked in the list, never what somebody typed.
  why: string
  // Why it came to IMHOGEN. Left out for a department or association contact.
  whyHere?: string
  link: string
}

// Sent to whoever decides about a team's supervisor when the team asks for another
// one, or the supervisor asks to stop.
export function replacementAsked(data: ReplacementAskedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. Reason: ${data.why}.`,
    data.whyHere
      ? `It came to IMHOGEN because: ${data.whyHere}.`
      : SIGN_IN_TO_DECIDE,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the request: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the request"),
  }
}
