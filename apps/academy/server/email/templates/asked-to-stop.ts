import { layout, type RenderedEmail } from "./html"

export type AskedToStopData = {
  name: string
  // As the bell says it.
  title: string
  link: string
}

// Sent to the leader when the supervisor asks to stop. It never says why.
export function askedToStop(data: AskedToStopData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. They still supervise it until somebody is chosen in their place. You can suggest someone on the Team page.`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the team: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the team"),
  }
}
