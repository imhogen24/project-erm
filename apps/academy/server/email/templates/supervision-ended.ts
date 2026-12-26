import { layout, type RenderedEmail } from "./html"

export type SupervisionEndedData = {
  name: string
  project: string
  link: string
}

// Sent to a supervisor who was replaced. It never says why.
export function supervisionEnded(data: SupervisionEndedData): RenderedEmail {
  const title = `You no longer supervise ${data.project}`

  const lines = [
    `Hello ${data.name},`,
    `${title}. What you approved stays under your name.`,
  ]

  return {
    subject: title,
    text: [...lines, `Open Academy: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open Academy"),
  }
}
