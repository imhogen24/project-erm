import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects, type ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { routes } from "@/lib/project-routes"
import {
  chaptersOf,
  isChapter,
  placedChapters,
  type PlacedChapter,
} from "@/lib/thesis"
import { approvalsInForce } from "@/server/phases/approvals"
import { phasesOf } from "@/server/phases/read-phases"

type Of = { projectId: string; track: ServiceTrack }

// The chapters of the project's thesis as its route and its phases are now.
export const chaptersNow = async (
  database: Reader,
  { projectId, track }: Of
): Promise<PlacedChapter[]> =>
  placedChapters({
    track,
    phases: await phasesOf(database, projectId),
    approvals: await approvalsInForce(database, [projectId]),
  })

// The screens of a workbook that are chapters this project leaves out. None of any
// workbook but the last of its route.
export async function leftOutChapters(
  database: Reader,
  { projectId, track, workbook }: Of & { workbook: Workbook }
): Promise<ReadonlySet<string>> {
  const last = routes[track].phases.at(-1)!.workbook

  if (workbook !== last || chaptersOf(workbook).length === 0) {
    return new Set()
  }

  return new Set(
    (await chaptersNow(database, { projectId, track }))
      .filter(({ leftOut }) => leftOut !== undefined)
      .map(({ toolId }) => toolId)
  )
}

// Whether a screen is such a chapter, so that nobody opens it or writes in it.
export async function isLeftOutChapter(
  database: Reader,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<boolean> {
  if (!isChapter(toolId)) {
    return false
  }

  const [project] = await database
    .select({ track: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))

  return (
    project !== undefined &&
    (await chaptersNow(database, { projectId, track: project.track })).some(
      (chapter) => chapter.toolId === toolId && chapter.leftOut !== undefined
    )
  )
}
