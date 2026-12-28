import { layout, type RenderedEmail } from "./html"

export type ClosingRefundData = {
  name: string
  project: string
  // Defaults to "the closing fee of <project>".
  forWhat?: string
  // "GHS 50".
  amount: string
  link: string
}

const LINK = "Open Academy"

// Sent to whoever paid, when their money is on its way back.
export function closingRefundSent({
  name,
  project,
  forWhat,
  amount,
  link,
}: ClosingRefundData): RenderedEmail {
  const about = forWhat ?? `the closing fee of ${project}`

  const lines = [
    `Hello ${name},`,
    `${amount} that you paid towards ${about} is on its way back to you, the way you paid it. It can take a few working days.`,
  ]

  return {
    subject: `${amount} is on its way back to you`,
    text: [...lines, `${LINK}: ${link}`].join("\n\n"),
    html: layout(lines, link, LINK),
  }
}
