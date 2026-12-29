import type { ActionContext } from "@imhogen/engine/context"
import { and, asc, eq } from "drizzle-orm"

import {
  personProjectRoles,
  projectDetails,
  projects,
  roles as allRoles,
  workspaceMembers,
  workspaces,
  type ProjectDetails,
  type Role,
} from "@/db/schema"
import type { ProjectState } from "@/lib/project-state"
import { routeName } from "@/lib/project-routes"
import { progressOf, type Progress } from "@/lib/road-progress"
import { tilePhaseOf, type TilePhase } from "@/lib/tile-phase"
import { phaseStatesOf } from "@/server/phases/phase-states"

import { isActive, type Project } from "./with-project"

export type ListedProject = {
  id: string
  title: string
  code: string
  route: string
  roles: Role[]
  state: ProjectState
  // The phase that opened last, once the project is ready.
  phase?: TilePhase
  // How far along its road it is.
  progress: Progress
  // Its workspace, when the person is in it.
  workspace?: { id: string; name: string }
}

export function stateOf(
  project: Pick<Project, "status">,
  { readyAt }: Pick<ProjectDetails, "readyAt">
): ProjectState {
  if (project.status === "completed") {
    return "completed"
  }

  if (!isActive(project)) {
    return "closed"
  }

  return readyAt ? "ready" : "setting_up"
}

// Every project the actor holds a role on, and no other: IMHOGEN's staff see no
// more than anyone. Those of `workspaceId` come first, and finished and closed ones last.
export async function listMyProjects({
  ctx: { database, actor },
  input: { workspaceId },
}: {
  ctx: ActionContext
  input: { workspaceId?: string }
}): Promise<ListedProject[]> {
  const rows = await database
    .select({
      project: projects,
      details: projectDetails,
      role: personProjectRoles.role,
      workspace: { id: workspaces.id, name: workspaces.name },
      memberId: workspaceMembers.personId,
    })
    .from(personProjectRoles)
    .innerJoin(projects, eq(projects.id, personProjectRoles.projectId))
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .leftJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaces.id),
        eq(workspaceMembers.personId, actor)
      )
    )
    .where(eq(personProjectRoles.personId, actor))
    .orderBy(asc(projects.name), asc(projects.id))

  const byId = Map.groupBy(rows, ({ project }) => project.id)
  const phases = await phaseStatesOf(database, [...byId.keys()])

  const listed = [...byId.values()].map((same): ListedProject => {
    const { project, details, workspace, memberId } = same[0]!

    return {
      id: project.id,
      title: project.name,
      code: project.requestId,
      route: routeName(details),
      roles: allRoles.filter((role) => same.some((row) => row.role === role)),
      state: stateOf(project, details),
      phase: tilePhaseOf(project, phases),
      progress: progressOf(
        project.serviceTrack,
        phases.filter(({ projectId }) => projectId === project.id)
      ),
      workspace: memberId ? workspace : undefined,
    }
  })

  const place = ({ state, workspace }: ListedProject) =>
    (state === "closed" || state === "completed" ? 2 : 0) +
    (workspaceId !== undefined && workspace?.id === workspaceId ? 0 : 1)

  // Stable, so the names stay in order.
  return listed.toSorted((one, other) => place(one) - place(other))
}
