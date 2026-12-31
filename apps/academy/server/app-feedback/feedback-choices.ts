import type { Reader } from "@imhogen/engine/permissions"
import { asc, eq } from "drizzle-orm"

import {
  personProfiles,
  personProjectRoles,
  projects,
  type Role,
} from "@/db/schema"
import type { FeedbackChoices } from "@/lib/app-feedback"
import { groupShortName } from "@/lib/groups"
import { isStudentRole } from "@/server/projects/project-people"
import { groupsOf } from "@/server/supervisors/groups-of"
import { isStudentAccount } from "@/server/supervisors/is-student"

async function profileOf(database: Reader, personId: string) {
  const [profile] = await database
    .select({ persona: personProfiles.persona })
    .from(personProfiles)
    .where(eq(personProfiles.personId, personId))

  return profile
}

// Whether this is a student's or a lecturer's account, who may send feedback. IMHOGEN's
// and finance staff have none, unlike with `isSetUp`.
export const hasPersonAccount = async (database: Reader, personId: string) =>
  (await profileOf(database, personId)) !== undefined

// The roles this person has, each with the projects they have it on, also finished and
// closed ones, or with the departments and associations they are a contact of. What the
// form offers and what the server takes are both read here.
export async function feedbackChoicesOf(
  database: Reader,
  personId: string
): Promise<FeedbackChoices> {
  const profile = await profileOf(database, personId)
  const isStudent = await isStudentAccount(database, personId)
  const groups = await groupsOf(database, personId)

  const held = await database
    .select({
      role: personProjectRoles.role,
      project: {
        id: projects.id,
        title: projects.name,
        code: projects.requestId,
        track: projects.serviceTrack,
      },
    })
    .from(personProjectRoles)
    .innerJoin(projects, eq(projects.id, personProjectRoles.projectId))
    .where(eq(personProjectRoles.personId, personId))
    .orderBy(asc(projects.name), asc(projects.id))

  // One with two roles of a student is there once.
  const on = (isRole: (role: Role) => boolean) => [
    ...new Map(
      held.flatMap(({ role, project }) =>
        isRole(role) ? [[project.id, project] as const] : []
      )
    ).values(),
  ]

  const supervised = on((role) => role === "SUP")
  const coSupervised = on((role) => role === "CoSupervisor")
  const mentored = on((role) => role === "Mentor")

  const groupsNamed = (kind: (typeof groups)[number]["kind"]) =>
    groups.flatMap((group) =>
      group.kind === kind ? [{ id: group.id, name: groupShortName(group) }] : []
    )

  const departments = groupsNamed("department")
  const associations = groupsNamed("association")

  const isSupervisor =
    !isStudent && (profile?.persona === "lecturer" || supervised.length > 0)

  const roles: (FeedbackChoices["roles"][number] & { has: boolean })[] = [
    {
      role: "student",
      has: isStudent,
      projects: on(isStudentRole),
      groups: [],
    },
    { role: "supervisor", has: isSupervisor, projects: supervised, groups: [] },
    {
      role: "co_supervisor",
      has: coSupervised.length > 0,
      projects: coSupervised,
      groups: [],
    },
    {
      role: "association_mentor",
      has: mentored.length > 0,
      projects: mentored,
      groups: [],
    },
    {
      role: "department_contact",
      has: departments.length > 0,
      projects: [],
      groups: departments,
    },
    {
      role: "association_contact",
      has: associations.length > 0,
      projects: [],
      groups: associations,
    },
  ]

  return {
    roles: roles.flatMap(({ has, role, projects: on, groups: of }) =>
      has ? [{ role, projects: on, groups: of }] : []
    ),
  }
}
