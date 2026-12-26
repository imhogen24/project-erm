import { layout, type RenderedEmail } from "./html"

export type SupervisorDeclinedData = {
  name: string
  // As the bell says it.
  title: string
  link: string
}

// Sent to the leader when the supervisor they invited declines.
export function supervisorDeclined(
  data: SupervisorDeclinedData
): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. Invite someone else to supervise the project.`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the team: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the team"),
  }
}
