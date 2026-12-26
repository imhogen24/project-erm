import { layout, type RenderedEmail } from "./html"

export const SIGN_IN_TO_DECIDE =
  "Sign in with this email address to decide. If you have no account yet, create one with it."

export type SupervisorToConfirmData = {
  name: string
  project: string
  askedBy: string
  supervisor: { name: string; email: string }
  // Why it came to IMHOGEN. Left out for a department or association contact.
  reason?: string
  link: string
}

// Sent to whoever may confirm a team's supervisor. A contact may have no
// account yet: the email they are known by is how they get in.
export function supervisorToConfirm(
  data: SupervisorToConfirmData
): RenderedEmail {
  const { name, email } = data.supervisor

  const lines = [
    `Hello ${data.name},`,
    `${data.askedBy} asked for ${name} (${email}) to supervise ${data.project}.`,
    data.reason
      ? `It came to IMHOGEN because: ${data.reason}.`
      : SIGN_IN_TO_DECIDE,
  ]

  return {
    subject: `Confirm a supervisor for ${data.project}`,
    text: [...lines, `Open the request: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open the request"),
  }
}
