import { layout, type RenderedEmail } from "./html"

export type SupervisorDecidedData = {
  name: string
  project: string
  supervisor: string
  // Set when the supervisor was refused.
  reason?: string
  link: string
}

// What happened to a supervisor, as the bell and the email's subject say it.
export function supervisorDecidedTitle({
  supervisor,
  project,
  reason,
}: Pick<SupervisorDecidedData, "supervisor" | "project" | "reason">) {
  return reason === undefined
    ? `${supervisor} is confirmed for ${project}`
    : `${supervisor} was not confirmed for ${project}`
}

// Sent to the student who asked for the supervisor. When a later check refuses
// one, IMHOGEN's staff get it too.
export function supervisorDecided(data: SupervisorDecidedData): RenderedEmail {
  const title = supervisorDecidedTitle(data)

  const lines = [
    `Hello ${data.name},`,
    `${title}.`,
    ...(data.reason === undefined ? [] : [`Reason: ${data.reason}`]),
  ]

  return {
    subject: title,
    text: [...lines, `Open Academy: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open Academy"),
  }
}
