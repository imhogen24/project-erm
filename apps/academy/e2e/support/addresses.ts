import { and, asc, eq } from "drizzle-orm"

import { departments } from "@/db/person-lists"
import {
  people,
  personProjectRoles,
  projects,
  supervisorGroups,
  workspaces,
} from "@/db/schema"
import { withDatabase } from "./data"

const HOLE = /<the id of ([^>]+?)(?:, from [^>]*)?>/

// A path of preview.ts with the id it names: a workspace by its name, a department by its
// subject, a project by its ID or its title. Of two projects with one title it is the one
// this person is on.
export async function addressOf(path: string, email: string) {
  const named = HOLE.exec(path)?.[1]

  if (!named) {
    return path
  }

  const id = await withDatabase(async (database) => {
    if (path.startsWith("/w/")) {
      const [workspace] = await database
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.name, named))
        .orderBy(asc(workspaces.createdAt))

      return workspace?.id
    }

    if (path.startsWith("/groups/")) {
      const [group] = await database
        .select({ id: supervisorGroups.id })
        .from(supervisorGroups)
        .where(
          eq(
            supervisorGroups.department,
            departments.find((each) => each === named) ?? "Other"
          )
        )
        .orderBy(asc(supervisorGroups.createdAt))

      return group?.id
    }

    if (named.startsWith("IGA-")) {
      const [project] = await database
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.requestId, named))

      return project?.id
    }

    const [theirs] = await database
      .select({ id: projects.id })
      .from(projects)
      .innerJoin(
        personProjectRoles,
        eq(personProjectRoles.projectId, projects.id)
      )
      .innerJoin(people, eq(people.id, personProjectRoles.personId))
      .where(and(eq(projects.name, named), eq(people.email, email)))

    const [any] = await database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.name, named))
      .orderBy(asc(projects.createdAt))

    return (theirs ?? any)?.id
  })

  if (!id) {
    throw new Error(`Nothing is called "${named}", which ${path} names.`)
  }

  return path.replace(HOLE, id)
}
