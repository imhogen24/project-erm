import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, inArray } from "drizzle-orm"

import {
  projectDetails,
  projectLinks,
  projects,
  type ServiceTrack,
  type Workspace,
} from "@/db/schema"
import { isProcessTrack } from "@/lib/project-routes"
import {
  checkLimit,
  limitsOf,
  noRoomForMachine,
} from "@/server/workspaces/check-limit"

// The statuses in which a project counts against its workspace's plan.
export const openStatuses = ["active", "on_hold"] as const

export type CountedProject = {
  id: string
  track: ServiceTrack
  // The project it comes from, for a linked one.
  sourceId?: string | null
}

// How many places these open projects take. The machines of an open process project
// take none, up to the plan's number of them beside each. When that project ends, its
// machine takes an ordinary place.
export function placesTaken(
  open: readonly CountedProject[],
  machinesBeside: number | null
): number {
  let free = 0

  for (const { id, track } of open) {
    if (isProcessTrack(track)) {
      const machines = open.filter(
        (each) => each.track === "AC-PD" && each.sourceId === id
      ).length

      free += Math.min(machines, machinesBeside ?? machines)
    }
  }

  return open.length - free
}

async function openProjectsOf(
  database: Reader,
  workspaceId: string
): Promise<CountedProject[]> {
  return database
    .select({
      id: projects.id,
      track: projects.serviceTrack,
      sourceId: projectLinks.sourceProjectId,
    })
    .from(projectDetails)
    .innerJoin(projects, eq(projects.id, projectDetails.projectId))
    .leftJoin(projectLinks, eq(projectLinks.projectId, projects.id))
    .where(
      and(
        eq(projectDetails.workspaceId, workspaceId),
        inArray(projects.status, [...openStatuses])
      )
    )
}

// How many projects of a workspace count against its plan now.
export const projectsInUse = async (
  database: Reader,
  workspace: Workspace
): Promise<number> =>
  placesTaken(
    await openProjectsOf(database, workspace.id),
    limitsOf(workspace).machinesBesideProcess
  )

// A linked project about to be started. Left out for an ordinary one.
export type LinkedStart = { track: ServiceTrack; sourceId: string }

// Refuses one more project than the workspace's plan has room for, counted as if it
// was there already. Call it with the workspace's row locked before adding one.
export async function assertRoomForProject(
  database: Reader,
  workspace: Workspace,
  linked?: LinkedStart
): Promise<void> {
  const limits = limitsOf(workspace)
  const open = await openProjectsOf(database, workspace.id)

  const after = placesTaken(
    [
      ...open,
      {
        id: "new",
        track: linked?.track ?? "AC-PD",
        sourceId: linked?.sourceId,
      },
    ],
    limits.machinesBesideProcess
  )

  const isMachineOfOpenProcess =
    linked?.track === "AC-PD" &&
    open.some(
      ({ id, track }) => id === linked.sourceId && isProcessTrack(track)
    )

  if (
    isMachineOfOpenProcess &&
    limits.activeProjects !== null &&
    after > limits.activeProjects
  ) {
    throw noRoomForMachine(workspace)
  }

  checkLimit({ workspace, limit: "activeProjects", inUse: after - 1 })
}
