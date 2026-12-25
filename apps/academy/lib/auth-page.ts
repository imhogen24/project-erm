import type { NameRules } from "@imhogen/engine/fields/person-name"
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

// Where the link that confirms an email opens: Your projects.
export const CONFIRM_PATH = "/"

export const EXAMPLE_EMAIL = "name@university.edu"

// A person's full name. The sign-up form checks it, and the server checks it
// again (server/auth/auth.ts).
export const NAME_RULES: NameRules = {
  min: 3,
  max: 100,
  tooShort: "Enter your full name.",
}
