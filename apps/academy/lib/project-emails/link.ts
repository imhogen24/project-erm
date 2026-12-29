import { cache } from "react"

import { myContext, type EnteredProject } from "@/lib/projects"
import { hasEmailsPage } from "@/server/project-emails/access"

// Whether the signed-in person has the page Emails of this project, for the menu.
// `opened` is what enterProject gave the page, the same for one request, so this is
// asked once.
export const emailsLink = cache(async (opened: EnteredProject) =>
  hasEmailsPage(await myContext(), opened)
)
