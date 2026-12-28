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
