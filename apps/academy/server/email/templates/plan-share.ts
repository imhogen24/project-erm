import { layout, type RenderedEmail } from "./html"

export type PlanShareData = {
  name: string
  workspace: string
  // "Capstone Pro, 16 weeks".
  pass: string
  // "GHS 100".
  share: string
  link: string
}

const LINK = "Open Plan"

const written = (
  subject: string,
  lines: string[],
  link: string
): RenderedEmail => ({
  subject,
  text: [...lines, `${LINK}: ${link}`].join("\n\n"),
  html: layout(lines, link, LINK),
})

// Sent to each student when a workspace splits the price of a plan, and to one who joins
// later.
export const planShareAsked = ({
  name,
  workspace,
  pass,
  share,
  link,
}: PlanShareData): RenderedEmail =>
  written(
    `Your share of ${pass} for ${workspace} is ${share}`,
    [
      `Hello ${name},`,
      `${workspace} buys ${pass}, and its students split the price equally. Your share is ${share}. Pay it with Mobile Money or a card.`,
    ],
    link
  )

// Sent once, to a student whose share still waits two days later.
export const planShareReminder = ({
  name,
  workspace,
  pass,
  share,
  link,
}: PlanShareData): RenderedEmail =>
  written(
    `Your share of ${pass} for ${workspace} still waits`,
    [
      `Hello ${name},`,
      `Your share of ${pass} for ${workspace} is not paid yet. It is ${share}. The plan starts on the day everything is paid.`,
    ],
    link
  )
