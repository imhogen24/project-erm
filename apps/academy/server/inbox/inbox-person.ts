import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray } from "drizzle-orm"

import {
  personProjectRoles,
  projectPhases,
  projects,
  type ProjectPhase,
  type Role,
  type ServiceTrack,
} from "@/db/schema"
import type { InboxRow } from "@/lib/inbox"
import type { Doer, ProjectNow } from "@/lib/minutes/steps"
import { confirmsFor, type Confirms } from "@/server/phases/read-reviews"
import { isStudentRole } from "@/server/projects/project-people"

// A project under way on which the person holds a role now.
export type InboxProject = {
  id: string
  name: string
  code: string
  track: ServiceTrack
  roles: Role[]
  isStudent: boolean
  // Its confirmed supervisor now, and no student on it.
  supervises: boolean
  // Those that have opened.
  phases: ProjectPhase[]
}

// Whose inbox is read, with all their projects at once. Every source of rows takes it.
export type InboxPerson = {
  database: Reader
  actor: string
  projects: InboxProject[]
  confirms: Confirms
}

export type InboxSource = (person: InboxPerson) => Promise<InboxRow[]>

export async function inboxPersonOf({
  database,
  actor,
}: ActionContext): Promise<InboxPerson> {
  const confirms = confirmsFor(database, actor)

  const held = await database
    .select({
      id: projects.id,
      name: projects.name,
      code: projects.requestId,
      track: projects.serviceTrack,
      role: personProjectRoles.role,
    })
    .from(personProjectRoles)
    .innerJoin(projects, eq(projects.id, personProjectRoles.projectId))
    .where(
      and(eq(personProjectRoles.personId, actor), eq(projects.status, "active"))
    )
    .orderBy(asc(projects.id))

  const byProject = [...Map.groupBy(held, ({ id }) => id).values()]

  const phases =
    byProject.length === 0
      ? []
      : await database
          .select()
          .from(projectPhases)
          .where(
            inArray(
              projectPhases.projectId,
              byProject.map(([first]) => first!.id)
            )
          )
          .orderBy(asc(projectPhases.openedAt), asc(projectPhases.workbook))

  return {
    database,
    actor,
    confirms,
    projects: await Promise.all(
      byProject.map(async (rows): Promise<InboxProject> => {
        const { id, name, code, track } = rows[0]!
        const roles = rows.map(({ role }) => role)
        const isStudent = roles.some(isStudentRole)

        return {
          id,
          name,
          code,
          track,
          roles,
          isStudent,
          supervises:
            !isStudent && roles.includes("SUP") && (await confirms(id)),
          phases: phases.filter(({ projectId }) => projectId === id),
        }
      })
    ),
  }
}

export const idsOf = (projects: readonly InboxProject[]) =>
  projects.map(({ id }) => id)

// The project as a row shows it.
export const shownProject = ({
  id,
  name,
  code,
}: InboxRow["project"]): InboxRow["project"] => ({ id, name, code })

// What the rules of minutes ask of a project and of a person (lib/minutes/steps.ts).
// The inbox has only projects under way.
export const nowOf = ({ track, phases }: InboxProject): ProjectNow => ({
  status: "active",
  track,
  phases,
})

export const doerOn = (
  { roles, isStudent, supervises }: InboxProject,
  id: string
): Doer => ({ id, isLeader: roles.includes("PL"), isStudent, supervises })
