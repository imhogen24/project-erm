import type { Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, isNull } from "drizzle-orm"

import { projectDetails, workspaces } from "@/db/schema"

import { limitsOf } from "./check-limit"

// The clean copy of a thesis: the PDF without the watermark. It stays unlocked until
// a settled closing fee is taken back (docs/ACADEMY_STUDIOS/_.md).

async function standingOf(database: Reader, projectId: string) {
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

  return project
}

// Whether the plan of the project's workspace asks for the closing fee now.
export async function owesClosingFee(
  database: Reader,
  projectId: string
): Promise<boolean> {
  const project = await standingOf(database, projectId)

  return !project || limitsOf(project).paysClosingFee
}

// Whether the thesis, and each chapter of it, has the watermark now. Who downloads does
// not matter, nor whether the PDFs of single screens are clean (hasWatermark).
export async function hasThesisWatermark(
  database: Reader,
  projectId: string
): Promise<boolean> {
  const project = await standingOf(database, projectId)

  return !project || (!project.unlockedAt && limitsOf(project).paysClosingFee)
}

// Unlocks the clean copy inside the caller's transaction. The final approval calls it on
// a plan that owes no closing fee, and the payment of that fee once it is settled. A
// second call changes nothing. It checks nobody's rights: the caller does.
export async function unlockCleanCopy(
  transaction: Transaction,
  projectId: string,
  now: Date = new Date()
): Promise<void> {
  await transaction
    .update(projectDetails)
    .set({ cleanCopyUnlockedAt: now })
    .where(
      and(
        eq(projectDetails.projectId, projectId),
        isNull(projectDetails.cleanCopyUnlockedAt)
      )
    )
}

// Puts the watermark back inside the caller's transaction. Only takeFeeBack
// (server/refunds/take-fee-back.ts) calls it, which has checked who asks.
export async function lockCleanCopy(
  transaction: Transaction,
  projectId: string
): Promise<void> {
  await transaction
    .update(projectDetails)
    .set({ cleanCopyUnlockedAt: null })
    .where(eq(projectDetails.projectId, projectId))
}
