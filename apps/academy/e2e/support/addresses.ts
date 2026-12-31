import { and, asc, eq } from "drizzle-orm"

import { departments } from "@/db/person-lists"
import {
  appFeedback,
  meetings,
  people,
  personProjectRoles,
  projectEmails,
  projects,
  supervisorGroups,
  vouchers,
  workspaces,
} from "@/db/schema"
import { readCode } from "@/lib/vouchers"
import { withDatabase } from "./data"

const HOLE = /<the id of ([^>]+?)(?:, from [^>]*)?>/

// A path of preview.ts with every id it names: a workspace by its name, a department by its
// subject, a voucher by its code, feedback by the email of its writer, a meeting by its
// title, an email by its subject, and a project by its ID or its title. Of two projects with
// one title it is the one this person is on.
export async function addressOf(path: string, email: string): Promise<string> {
  const hole = HOLE.exec(path)
  const named = hole?.[1]

  if (!hole || !named) {
    return path
  }

  const before = path.slice(0, hole.index)
  // The project a meeting or an email is of, whose id was filled in first.
  const inside = before.split("/")[2] ?? ""

  const id = await withDatabase(async (database) => {
    if (path.startsWith("/w/")) {
      const [workspace] = await database
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.name, named))
        .orderBy(asc(workspaces.createdAt))

      return workspace?.id
    }

    if (path.startsWith("/feedback/received/")) {
      const [feedback] = await database
        .select({ id: appFeedback.id })
        .from(appFeedback)
        .innerJoin(people, eq(people.id, appFeedback.personId))
        .where(eq(people.email, named))
        .orderBy(asc(appFeedback.sentAt))

      return feedback?.id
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

    if (before.endsWith("/vouchers/")) {
      const [voucher] = await database
        .select({ id: vouchers.id })
        .from(vouchers)
        .where(eq(vouchers.code, readCode(named)))

      return voucher?.id
    }

    if (before.endsWith("/meetings/")) {
      const [meeting] = await database
        .select({ id: meetings.id })
        .from(meetings)
        .where(and(eq(meetings.title, named), eq(meetings.projectId, inside)))

      return meeting?.id
    }

    if (before.endsWith("/emails/")) {
      const [sent] = await database
        .select({ id: projectEmails.id })
        .from(projectEmails)
        .where(
          and(
            eq(projectEmails.subject, named),
            eq(projectEmails.projectId, inside)
          )
        )
        .orderBy(asc(projectEmails.createdAt))

      return sent?.id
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

  return addressOf(path.replace(HOLE, id), email)
}
