import { layout, type RenderedEmail } from "./html"

export type ProjectReadyData = {
  name: string
  // As the bell says it.
  title: string
  link: string
}

// Sent to the leader once everything before the first phase is ready.
export function projectReady(data: ProjectReadyData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. The form, the team, the supervisor and the calendar are all in place.`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the project: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the project"),
  }
}
