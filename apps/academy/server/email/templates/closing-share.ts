import { layout, type RenderedEmail } from "./html"

export type ClosingShareData = {
  name: string
  project: string
  // "GHS 50".
  share: string
  link: string
}

const LINK = "Open Closing fee"

const written = (
  subject: string,
  lines: string[],
  link: string
): RenderedEmail => ({
  subject,
  text: [...lines, `${LINK}: ${link}`].join("\n\n"),
  html: layout(lines, link, LINK),
})

// Sent to each student when the team splits the closing fee, and to one who joins later.
export const closingShareAsked = ({
  name,
  project,
  share,
  link,
}: ClosingShareData): RenderedEmail =>
  written(
    `Your share of the closing fee of ${project} is ${share}`,
    [
      `Hello ${name},`,
      `Your team splits the closing fee of ${project} equally. Your share is ${share}. Pay it with Mobile Money or a card.`,
    ],
    link
  )

// Sent once, to a student whose share still waits two days later.
export const closingShareReminder = ({
  name,
  project,
  share,
  link,
}: ClosingShareData): RenderedEmail =>
  written(
    `Your share of the closing fee of ${project} still waits`,
    [
      `Hello ${name},`,
      `Your share of the closing fee of ${project} is not paid yet. It is ${share}. Your supervisor can give the final approval once the whole fee is paid.`,
    ],
    link
  )
