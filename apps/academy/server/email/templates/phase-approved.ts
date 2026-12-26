import { layout, type RenderedEmail } from "./html"

export type PhaseApprovedData = {
  name: string
  // "P1 of Cassava Peeler is approved".
  title: string
  // "P2 is open". Left out after the last phase.
  opens?: string
  link: string
}

// Sent to the leader when the supervisor approves a phase.
export function phaseApproved(data: PhaseApprovedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    ...(data.opens === undefined ? [] : [`${data.opens}.`]),
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the phase: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the phase"),
  }
}
