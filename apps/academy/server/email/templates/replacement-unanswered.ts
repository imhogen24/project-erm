import { layout, type RenderedEmail } from "./html"
import { SIGN_IN_TO_DECIDE } from "./supervisor-to-confirm"

export type ReplacementUnansweredData = {
  name: string
  // As the bell says it, such as "No answer from Dr. K. Mensah-Bonsu about …".
  title: string
  // Why it is with IMHOGEN. Left out for a department or association contact.
  whyHere?: string
  link: string
}

// Sent to whoever decides when the supervisor they chose did not answer in time.
export function replacementUnanswered(
  data: ReplacementUnansweredData
): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. Choose someone else to supervise the project. Until you do, they may still accept.`,
    data.whyHere
      ? `It is with IMHOGEN because: ${data.whyHere}.`
      : SIGN_IN_TO_DECIDE,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the waiting list: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the waiting list"),
  }
}
