import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projectDetails, workspaces } from "@/db/schema"

import { limitsOf } from "./check-limit"

// The closing fee check before the final approval. Payments are not built yet,
// so the switch stays off here. The payment stage settles the fee by unlocking
// the clean copy (`unlockCleanCopy` in clean-copy.ts), then turns this switch
// on. It is not an environment variable, so nobody can turn it on before
// payments exist.
export const CLOSING_FEE_CHECK_ON = false

export type ClosingFeeAnswer =
  | "not_asked"
  | "settled"
  | "nothing_owed"
  | "owed"

// Whether the closing fee holds back the final approval of this project. The
// rules are checked in order, and the first that fits counts. Never depends on
// who asks.
export async function closingFeeOf(
  database: Reader,
  projectId: string,
  { checkOn = CLOSING_FEE_CHECK_ON }: { checkOn?: boolean } = {}
): Promise<ClosingFeeAnswer> {
  if (!checkOn) {
    return "not_asked"
  }

  const [project] = await database
    .select({
      unlockedAt: projectDetails.cleanCopyUnlockedAt,
      plan: workspaces.plan,
      planEndsOn: workspaces.planEndsOn,
      ownLimits: workspaces.ownLimits,
    })
    .from(projectDetails)
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .where(eq(projectDetails.projectId, projectId))

  if (project?.unlockedAt) {
    return "settled"
  }

  if (project && !limitsOf(project).paysClosingFee) {
    return "nothing_owed"
  }

  return "owed"
}
