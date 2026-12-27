import type { Reader } from "@imhogen/engine/permissions"
import { asc, eq } from "drizzle-orm"

import {
  projectDetails,
  projectLinks,
  projects,
  type ProjectLink,
} from "@/db/schema"

// Where a project came from, for one started from another project's result. It checks
// nobody's rights: the caller does.
export async function linkOf(
  database: Reader,
  projectId: string
): Promise<ProjectLink | undefined> {
  const [link] = await database
    .select()
    .from(projectLinks)
    .where(eq(projectLinks.projectId, projectId))

  return link
}

// Every project that was started from this one, the oldest first.
export const linksFrom = (database: Reader, sourceProjectId: string) =>
  database
    .select({
      link: projectLinks,
      project: projects,
      readyAt: projectDetails.readyAt,
    })
    .from(projectLinks)
    .innerJoin(projects, eq(projects.id, projectLinks.projectId))
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .where(eq(projectLinks.sourceProjectId, sourceProjectId))
    .orderBy(asc(projectLinks.startedAt), asc(projectLinks.projectId))
