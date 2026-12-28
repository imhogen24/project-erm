import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, desc, eq, type SQL } from "drizzle-orm"

import {
  people,
  personProfiles,
  personProjectRoles,
  projectDetails,
  projects,
  workspaceMembers,
  type WorkspaceRole,
} from "@/db/schema"
import type { ProjectPerson } from "@/server/projects/project-people"

const isMember = (workspaceId: string, more?: SQL) =>
  and(eq(workspaceMembers.workspaceId, workspaceId), more)

// The students who are members of a workspace and share what it buys, its owner first and
// then by name. A lecturer who owns it is not among them.
export const studentsIn = (
  database: Reader,
  workspaceId: string
): Promise<ProjectPerson[]> =>
  database
    .select({ id: people.id, name: people.name, email: people.email })
    .from(workspaceMembers)
    .innerJoin(people, eq(people.id, workspaceMembers.personId))
    .innerJoin(personProfiles, eq(personProfiles.personId, people.id))
    .where(isMember(workspaceId, eq(personProfiles.persona, "student")))
    .orderBy(
      desc(eq(workspaceMembers.role, "owner")),
      asc(people.name),
      asc(people.id)
    )

export const membersOf = async (
  database: Reader,
  workspaceId: string
): Promise<string[]> =>
  (
    await database
      .select({ id: workspaceMembers.personId })
      .from(workspaceMembers)
      .where(isMember(workspaceId))
  ).map(({ id }) => id)

// The owner of the workspace and each Project Lead of an active project in it, once per
// person even when someone is both.
export async function planManagersOf(
  database: Reader,
  workspaceId: string
): Promise<ProjectPerson[]> {
  const [owners, leaders] = await Promise.all([
    database
      .select({ id: people.id, name: people.name, email: people.email })
      .from(workspaceMembers)
      .innerJoin(people, eq(people.id, workspaceMembers.personId))
      .where(isMember(workspaceId, eq(workspaceMembers.role, "owner")))
      .orderBy(asc(people.id)),
    database
      .select({ id: people.id, name: people.name, email: people.email })
      .from(personProjectRoles)
      .innerJoin(people, eq(people.id, personProjectRoles.personId))
      .innerJoin(projects, eq(projects.id, personProjectRoles.projectId))
      .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
      .where(
        and(
          eq(personProjectRoles.role, "PL"),
          eq(projects.status, "active"),
          eq(projectDetails.workspaceId, workspaceId)
        )
      )
      .orderBy(asc(people.id)),
  ])

  const seen = new Map<string, ProjectPerson>()

  for (const person of [...owners, ...leaders]) {
    seen.set(person.id, person)
  }

  return [...seen.values()]
}

// Whether a member may start and change a purchase: the owner of the workspace, or the
// leader of an active project in it, as the owner may have left the team.
export async function mayStartPurchase(
  database: Reader,
  {
    workspaceId,
    personId,
    role,
  }: { workspaceId: string; personId: string; role: WorkspaceRole }
): Promise<boolean> {
  if (role === "owner") {
    return true
  }

  const leads = await database
    .select({ id: projects.id })
    .from(personProjectRoles)
    .innerJoin(projects, eq(projects.id, personProjectRoles.projectId))
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .where(
      and(
        eq(personProjectRoles.personId, personId),
        eq(personProjectRoles.role, "PL"),
        eq(projects.status, "active"),
        eq(projectDetails.workspaceId, workspaceId)
      )
    )
    .limit(1)

  return leads.length > 0
}
