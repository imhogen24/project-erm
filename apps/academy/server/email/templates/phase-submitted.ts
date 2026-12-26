import { layout, type RenderedEmail } from "./html"

export type PhaseSubmittedData = {
  name: string
  // As the bell says it.
  title: string
  submittedBy: string
  link: string
}

// Sent to the supervisor when a team submits a phase.
export function phaseSubmitted(data: PhaseSubmittedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    `Submitted by ${data.submittedBy}.`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the phase: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the phase"),
  }
}
