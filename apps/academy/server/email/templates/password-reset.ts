import { RESET_LINK_MINUTES } from "@imhogen/engine/auth/password-reset"

import { layout, type RenderedEmail } from "./html"

export type PasswordResetData = {
  name: string
  // To the page where a new password is chosen, with the token.
  link: string
}

// Sent to a person with a confirmed email who forgot the password, or whose address
// somebody else typed.
export function passwordReset(data: PasswordResetData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `Somebody asked for a new password for your IMHOGEN Academy account. The link works once, for ${RESET_LINK_MINUTES} minutes.`,
    "If it was not you, ignore this email. Your password stays as it is.",
  ]

  return {
    subject: "Choose a new password",
    text: [...lines, `Choose a new password: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Choose a new password"),
  }
}
