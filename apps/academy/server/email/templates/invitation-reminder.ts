import { layout, type RenderedEmail } from "./html"

export type InvitationReminderData = {
  name: string
  // As the bell says it.
  title: string
  project: string
  invitedBy: string
  days: number
  // Whether the email has no account yet, so the link makes one.
  isNew: boolean
  link: string
}

// Sent to somebody chosen as a project's new supervisor who has not answered yet.
export function invitationReminder(
  data: InvitationReminderData
): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${data.invitedBy} invited you to supervise ${data.project} on IMHOGEN Academy. The invitation has waited ${data.days} working days.`,
    data.isNew
      ? "Create an account with this email address to accept or decline."
      : "Sign in with this email address to accept or decline.",
    `If you do not know ${data.invitedBy}, ignore this email.`,
  ]

  const linkText = data.isNew ? "Create your account" : "Open the invitation"

  return {
    subject: data.title,
    text: [...lines, `${linkText}: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, linkText),
  }
}
