import { layout, type RenderedEmail } from "./html"

export type PlanEndEmailData = {
  name: string
  workspace: string
  plan: string
  // "25 Apr 2027".
  lastDay: string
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

// Sent before a paid plan's last day (14 to 4 days before, and 3 to 0 days before).
export const planEndingEmail = ({
  name,
  workspace,
  plan,
  lastDay,
  link,
}: PlanEndEmailData): RenderedEmail =>
  written(
    `${plan} for ${workspace} ends on ${lastDay}`,
    [
      `Hello ${name},`,
      `${plan} for ${workspace} ends on ${lastDay}. After that day the workspace is on Academy Free.`,
      `What changes when it ends: you cannot start a new project or invite a student while over Academy Free's limits (1 active project, 4 students in a team); PDFs of screens and minutes carry the Academy Free watermark again; and projects without final approval owe the closing fee, unless the last phase is submitted on or before ${lastDay} and approved without being sent back.`,
      "Nothing is lost: your projects, team members and work stay open and readable.",
    ],
    link
  )

// Sent once, 1 to 7 days after a paid plan's last day.
export const planEndedEmail = ({
  name,
  workspace,
  plan,
  lastDay,
  link,
}: PlanEndEmailData): RenderedEmail =>
  written(
    `${plan} for ${workspace} ended on ${lastDay}`,
    [
      `Hello ${name},`,
      `${plan} for ${workspace} ended on ${lastDay}. The workspace is on Academy Free.`,
      `What changed: starting a new project and inviting a student are paused while over Academy Free's limits (1 active project, 4 students in a team); PDFs of screens and minutes carry the Academy Free watermark again; and projects without final approval owe the closing fee, unless the last phase was submitted on or before ${lastDay} and has not been sent back since.`,
      "Nothing was lost: your projects, team members and work stayed open and readable.",
    ],
    link
  )
