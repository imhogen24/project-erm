import { layout, type RenderedEmail } from "./html"

export type TeamAskedData = {
  name: string
  // As the bell says it.
  title: string
  // The reason picked in the list, never what the team wrote.
  reason: string
  // For a supervisor who does not answer.
  endsOnDeciding: boolean
  link: string
}

// Sent to the supervisor when their team asks for another one.
export function teamAsked(data: TeamAskedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. Reason: ${data.reason}.`,
    data.endsOnDeciding
      ? "You still supervise the project. Approve the phase that waits, or send it back, and the request ends."
      : "You still supervise the project until somebody is chosen in your place.",
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the team: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the team"),
  }
}
