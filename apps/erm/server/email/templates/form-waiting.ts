import { layout, type RenderedEmail } from "./html"

export type FormWaitingData = {
  recordTitle: string
  projectName: string
  link: string
}

// Sent to the client when a form they fill in opens on their dashboard,
// such as D6.4's feedback form once the presentation's minutes lock.
export function formWaiting(data: FormWaitingData): RenderedEmail {
  const lines = [
    `A form for ${data.projectName} is waiting for you on your IMHOGEN dashboard.`,
    `Form: ${data.recordTitle}`,
    "You can save it and come back before you sign it.",
  ]

  return {
    subject: `Form waiting for you: ${data.recordTitle}`,
    text: [...lines, `Open it: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link),
  }
}
