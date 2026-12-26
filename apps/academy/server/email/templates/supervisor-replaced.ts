import { layout, type RenderedEmail } from "./html"

export type SupervisorReplacedData = {
  name: string
  // As the bell says it.
  title: string
  link: string
}

// Sent to the leader when the contact or IMHOGEN chose another supervisor. It
// never says why.
export function supervisorReplaced(
  data: SupervisorReplacedData
): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. They still have to accept.`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the team: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the team"),
  }
}
