import { layout, type RenderedEmail } from "./html"

export type PhaseApprovedData = {
  name: string
  // "P1 of Cassava Peeler is approved".
  title: string
  // "P2 is open". Left out after the last phase.
  opens?: string
  // The later phases that used what a change altered, such as "P2".
  marked?: readonly string[]
  link: string
}

const listed = new Intl.ListFormat("en-GB")

// Sent to the leader when the supervisor approves a phase.
export function phaseApproved({
  marked = [],
  ...data
}: PhaseApprovedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    ...(data.opens === undefined ? [] : [`${data.opens}.`]),
    ...(marked.length === 0
      ? []
      : [`${listed.format(marked)} used data that changed.`]),
  ]

  return {
    subject: data.title,
    text: [...lines, `Open the phase: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the phase"),
  }
}
