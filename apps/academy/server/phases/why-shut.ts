import { isAppWorkbook } from "@imhogen/engine/app-definition"
import type { Reader } from "@imhogen/engine/permissions"
import { getTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"

import { projects, type ProjectPhase } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { isSkipped } from "@/lib/phase-road"
import { refusals } from "@/lib/screen-refusals"

import { approvalsInForce } from "./approvals"
import { phasesOf } from "./read-phases"

// Why nothing can be done in a phase now, in the words people read: it was skipped, or
// it is not open. One that was put away is skipped only while it is off the road: on the
// road again, it waits for the phase before it.
export async function whyShut(
  database: Reader,
  { projectId, workbook }: { projectId: string; workbook: Workbook },
  phase: Pick<ProjectPhase, "state"> | undefined
): Promise<string> {
  if (phase && phase.state !== "skipped") {
    return refusals.phaseNotOpen
  }

  const [project] = await database
    .select({ track: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))

  return project &&
    isSkipped(
      {
        track: project.track,
        phases: await phasesOf(database, projectId),
        approvals: await approvalsInForce(database, [projectId]),
      },
      workbook
    )
    ? refusals.phaseSkipped
    : refusals.phaseNotOpen
}

// The same for the phase a screen belongs to.
export async function whyScreenShut(
  database: Reader,
  { projectId, toolId }: { projectId: string; toolId: string },
  phase: Pick<ProjectPhase, "state"> | undefined
): Promise<string> {
  const workbook = getTool(toolId)?.workbook

  return isAppWorkbook(workbook)
    ? whyShut(database, { projectId, workbook }, phase)
    : refusals.phaseNotOpen
}
