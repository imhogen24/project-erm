import type { NameRules } from "@imhogen/engine/fields/person-name"
import type { Persona } from "@/db/person-lists"

// The logo's words on the pages before a session (components/look/entrance.tsx) and on the
// public ones. The logo is the ERM's until Academy has its own.
export const authPage = { name: "IMHOGEN Academy" }

// Set up your account, where a person goes until they have sent it.
export const WELCOME_PATH = "/welcome"

// Where somebody who forgot the password asks for a link.
export const FORGOT_PASSWORD_PATH = "/forgot-password"

// Where the link in the email leads, with its token.
export const RESET_PASSWORD_PATH = "/reset-password"

// An address with the answer to "I am a" the person came with, such as
// /sign-up?as=lecturer, so it is chosen once they reach the form.
export function pathAs(path: string, as: Persona | undefined): string {
  return as ? `${path}?${new URLSearchParams({ as })}` : path
}

export const EXAMPLE_EMAIL = "name@university.edu"

// A person's full name. The sign-up form checks it, and the server checks it
// again (server/auth/auth.ts).
export const NAME_RULES: NameRules = {
  min: 3,
  max: 100,
  tooShort: "Enter your full name.",
}
