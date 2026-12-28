import { layout, type RenderedEmail } from "./html"

export type ClosingRefundData = {
  name: string
  project: string
  // "GHS 50".
  amount: string
  link: string
}

const LINK = "Open Academy"

// Sent to whoever paid, when their money is on its way back.
export function closingRefundSent({
  name,
  project,
  amount,
  link,
}: ClosingRefundData): RenderedEmail {
  const lines = [
    `Hello ${name},`,
    `${amount} that you paid towards the closing fee of ${project} is on its way back to you, the way you paid it. It can take a few working days.`,
  ]

  return {
    subject: `${amount} is on its way back to you`,
    text: [...lines, `${LINK}: ${link}`].join("\n\n"),
    html: layout(lines, link, LINK),
  }
}
