import { layout, type RenderedEmail } from "./html"

export type PhaseSentBackData = {
  name: string
  // As the bell says it.
  title: string
  reason: string
  link: string
}

// Sent to the leader when the supervisor sends a phase back.
export function phaseSentBack(data: PhaseSentBackData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    `What needs changing: ${data.reason}`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the phase: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the phase"),
  }
}
