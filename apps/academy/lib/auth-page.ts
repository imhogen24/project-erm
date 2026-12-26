import type { NameRules } from "@imhogen/engine/fields/person-name"
import type { Persona } from "@/db/person-lists"
import type { AuthFrameApp } from "@imhogen/ui/components/auth-frame"

// What Academy says on the pages before a session (@imhogen/ui's AuthFrame).
// The logo is the ERM's until Academy has its own.
export const authPage: AuthFrameApp = {
  name: "IMHOGEN Academy",
  logoAlt: "IMHO",
  art: {
    heading: "Every project, from first brief to thesis, in one place.",
  },
}

// Set up your account, where a person goes until they have sent it.
export const WELCOME_PATH = "/welcome"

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
