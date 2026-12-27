import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projectDetails, workspaces } from "@/db/schema"

import { limitsOf } from "./check-limit"

// The words across every page of a PDF of a team that does not pay.
export const WATERMARK = "IMHOGEN ACADEMY FREE"

// Whether the PDFs of a project's screens have the watermark now: the plan of its
// workspace decides, whoever downloads. It is only read, never refused, so not
// checkLimit.
export async function hasWatermark(
  database: Reader,
  projectId: string
): Promise<boolean> {
  const [workspace] = await database
    .select({
      plan: workspaces.plan,
      planEndsOn: workspaces.planEndsOn,
      ownLimits: workspaces.ownLimits,
    })
    .from(projectDetails)
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .where(eq(projectDetails.projectId, projectId))

  return !workspace || !limitsOf(workspace).pdfWithoutWatermark
}
