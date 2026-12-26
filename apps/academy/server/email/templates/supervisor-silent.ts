import { layout, type RenderedEmail } from "./html"

export type SupervisorSilentData = {
  name: string
  // As the bell says it, such as "P1 of … has waited 5 working days".
  title: string
  link: string
}

// Sent to the project's leader once a phase has waited so long that the team may ask
// for another supervisor.
export function supervisorSilent(data: SupervisorSilentData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}. Your team can now ask for a replacement of the supervisor.`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the team: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the team"),
  }
}
