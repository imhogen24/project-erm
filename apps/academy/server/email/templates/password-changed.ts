import { layout, type RenderedEmail } from "./html"

export type PasswordChangedData = {
  name: string
  // To the page that asks for a reset link.
  link: string
}

// Sent once a new password was saved through a reset link, so the owner of the account
// hears of it when it was somebody else.
export function passwordChanged(data: PasswordChangedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    "The password of your IMHOGEN Academy account was changed, and all other devices were signed out.",
    "If it was not you, choose a new password now.",
  ]

  return {
    subject: "Your password was changed",
    text: [...lines, `Choose a new password: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Choose a new password"),
  }
}
