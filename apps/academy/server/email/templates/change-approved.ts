import { layout, type RenderedEmail } from "./html"

export type ChangeApprovedData = {
  name: string
  // "P1 of Cassava Peeler is open for a change".
  title: string
  link: string
}

// Sent to the leader when the supervisor approves a change to a phase.
export function changeApproved(data: ChangeApprovedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    "Edit its screens, sign and submit it again.",
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the phase: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the phase"),
  }
}
