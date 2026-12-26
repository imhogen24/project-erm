import { layout, type RenderedEmail } from "./html"

export type ProjectInvitationData = {
  name: string
  project: string
  invitedBy: string
  // As what, such as "a student" or "supervisor".
  as: string
  // Whether the email has no account yet, so the link makes one.
  isNew: boolean
  link: string
}

// Sent to whoever is invited to a project. It holds no secret: they answer once
// they are signed in with the address it went to.
export function projectInvitation(data: ProjectInvitationData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.invitedBy} invites you to ${data.project} on IMHOGEN Academy, as ${data.as}.`,
    data.isNew
      ? "Create an account with this email address to answer."
      : "Sign in with this email address to answer.",
    `If you do not know ${data.invitedBy}, ignore this email.`,
  ]

  const linkText = data.isNew ? "Create your account" : "Open the invitation"

  return {
    subject: `${data.invitedBy} invites you to ${data.project}`,
    text: [...lines, `${linkText}: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, linkText),
  }
}
