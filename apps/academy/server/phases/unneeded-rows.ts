import type { UnneededRows } from "@imhogen/engine/fields/unneeded-rows"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import { hasRouteRows, unneededRowsOf } from "@/lib/needed-rows"
import { skippedPhases } from "@/lib/phase-road"

import { approvalsInForce } from "./approvals"
import { phasesOf } from "./read-phases"

// The fixed rows of a screen that this project does not need, as its route and its road
// are now. The one place that says so: the hook of the engine asks it for every save and
// submission, and the page, the PDF and the export ask it too.
export async function unneededRowsOn(
  database: Reader,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<UnneededRows> {
  if (!hasRouteRows(toolId)) {
    return new Map()
  }

  const [project] = await database
    .select({ track: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))

  if (!project) {
    return new Map()
  }

  const { track } = project
  const phases = await phasesOf(database, projectId)
  const approvals = await approvalsInForce(database, [projectId])

  return unneededRowsOf(
    toolId,
    track,
    skippedPhases({ track, phases, approvals }).map(({ workbook }) => workbook)
  )
}
