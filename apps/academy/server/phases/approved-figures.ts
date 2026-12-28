import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import type { ApprovedFigures } from "@/lib/des-simulation"

import { approvedCapacity } from "./approved-capacity"
import { approvedLine } from "./approved-line"
import { approvedSteps } from "./approved-steps"

// What the approved earlier phases of the project's route say of the numbers a simulation
// is compared on, for P6.3. A phase that is not approved now, or has no answers, gives
// none.
export async function approvedFigures(
  database: Reader,
  projectId: string
): Promise<ApprovedFigures> {
  const [project] = await database
    .select({ track: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))

  if (project?.track === "AC-PR-B") {
    const line = await approvedLine(database, projectId)

    return { "CAL-01": line?.designBasis.rawFeedRate }
  }

  const capacity = await approvedCapacity(database, projectId)
  const process = await approvedSteps(database, projectId)

  return {
    "CAL-01": capacity?.figures.outputNow,
    "CAL-02": capacity?.figures.longestCycle?.value,
    // The times of no step add up to 0, which nobody measured.
    "CAL-04": process?.steps.length ? process.figures.leadTime : undefined,
  }
}
