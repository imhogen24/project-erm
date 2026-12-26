import { layout, type RenderedEmail } from "./html"

export type PhaseApprovedData = {
  name: string
  // "P1 of Cassava Peeler is approved".
  title: string
  // Why only the thesis opened.
  reason?: string
  // What follows, such as "P2 is open". Nothing after the last phase.
  follows?: readonly string[]
  // The later phases that used what a change altered, such as "P2".
  marked?: readonly string[]
  link: string
}

const listed = new Intl.ListFormat("en-GB")

// Sent to the leader when the supervisor approves a phase.
export function phaseApproved({
  marked = [],
  follows = [],
  ...data
}: PhaseApprovedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.title}.`,
    ...(data.reason === undefined ? [] : [`Reason: ${data.reason}`]),
    ...follows.map((each) => `${each}.`),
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
