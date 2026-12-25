import type { NameRules } from "@imhogen/engine/fields/person-name"
import type { AuthFrameApp } from "@imhogen/ui/components/auth-frame"

// What the ERM says on the pages before a session (@imhogen/ui's AuthFrame).
export const authPage: AuthFrameApp = {
  name: "IMHOGEN ERM",
  logoAlt: "IMHO",
  art: {
    heading: "Every project, from onboarding to handover, in one record.",
    line: "Thirteen workbooks, one place, and a record of every change.",
  },
}

// Where the link that confirms an email opens: Your projects.
export const CONFIRM_PATH = "/"

export const EXAMPLE_EMAIL = "name@company.com"

// Any name will do, so long as there is one.
export const NAME_RULES: NameRules = { min: 1, tooShort: "Enter your name." }
