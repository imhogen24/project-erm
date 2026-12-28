import { cache } from "react"

import { getDatabase } from "@/server/database"
import type { EnteredProject } from "@/lib/projects"
import { hasMeetingsPage } from "@/server/meetings/access"

// Whether a project has the page Meetings, for the menu. `opened` is what enterProject
// gave the page.
export const hasMeetingsLink = cache(({ project }: EnteredProject) =>
  hasMeetingsPage(getDatabase(), project.id)
)
