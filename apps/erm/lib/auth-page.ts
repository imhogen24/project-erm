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
