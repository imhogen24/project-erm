import { layout, type RenderedEmail } from "./html"

export type PhasePutBackData = {
  name: string
  // As the bell says it, with the project's name.
  title: string
  // "P7 is open", for the rare one that opened with it.
  opens?: string
  reason: string
  link: string
}

// Sent to the leader when the supervisor puts the approved version of a phase back.
export function phasePutBack(data: PhasePutBackData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    ...(data.opens === undefined ? [] : [`${data.opens}.`]),
    `Reason: ${data.reason}`,
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the phase: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the phase"),
  }
}
