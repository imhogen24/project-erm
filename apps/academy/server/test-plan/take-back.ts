import type { TransactionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq, isNull } from "drizzle-orm"

import { testPlanReviews } from "@/db/schema"
import { phaseWaits } from "@/server/supervisors/phase-waits"
import { endSilence } from "@/server/supervisors/replacements"

import { auditPlan } from "./audit-plan"
import { planHashOf } from "./plan-content"
import { PLAN_WORKBOOK } from "./plan-state"
import { clearPlanWaiting } from "./tell-plan"

const waitingIn = (projectId: string) =>
  and(
    eq(testPlanReviews.projectId, projectId),
    eq(testPlanReviews.workbook, PLAN_WORKBOOK),
    isNull(testPlanReviews.decision),
    isNull(testPlanReviews.replacedAt)
  )

// Ends the request that waits, if there is one, and says whether there was. The caller
// holds the project and the phase.
export async function takePlanBack(
  by: TransactionContext,
  projectId: string,
  now: Date
): Promise<boolean> {
  const { transaction } = by

  const taken = await transaction
    .update(testPlanReviews)
    .set({ replacedAt: now })
    .where(waitingIn(projectId))
    .returning({ id: testPlanReviews.id })

  if (taken.length === 0) {
    return false
  }

  await clearPlanWaiting(transaction, projectId)
  await auditPlan(by, projectId, "waiting", { review: "taken_back" })

  return true
}

// Called as P6.1 is saved, with its phase held: a change to what waits takes the request
// back, and with it a "Does not answer" once nothing else waits for the supervisor: an
// earlier phase that is in review still justifies it. A save of the same answers does not.
export async function planEdited(
  by: TransactionContext,
  projectId: string,
  payload: JsonObject
): Promise<void> {
  const [waiting] = await by.transaction
    .select({ contentHash: testPlanReviews.contentHash })
    .from(testPlanReviews)
    .where(waitingIn(projectId))

  if (!waiting || waiting.contentHash === planHashOf(payload)) {
    return
  }

  const now = new Date()

  if (
    (await takePlanBack(by, projectId, now)) &&
    !(await phaseWaits(by.transaction, [projectId], now)).has(projectId)
  ) {
    await endSilence(by, { projectId, now })
  }
}
