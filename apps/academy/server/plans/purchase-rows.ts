import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, isNull } from "drizzle-orm"

import { closingPayments, workspaces } from "@/db/schema"
import { planMessages, planPath } from "@/lib/plan-page"
import { passName, passOf } from "@/lib/plan-passes"
import {
  belongsTo,
  isOfPlan,
  type PlanPayment,
} from "@/server/closing-fee/payment-owner"
import type { ShareWords } from "@/server/closing-fee/share-words"
import {
  planShareAsked,
  planShareReminder,
} from "@/server/email/templates/plan-share"
import { workspaceNotFound } from "@/server/workspaces/workspace-errors"

// The purchase of a workspace that is neither settled nor ended. It has at most one.
export async function openPurchaseOf(
  database: Reader,
  workspaceId: string
): Promise<PlanPayment | undefined> {
  const [payment] = await database
    .select()
    .from(closingPayments)
    .where(
      and(
        belongsTo({ workspaceId }),
        isNull(closingPayments.settledAt),
        isNull(closingPayments.endedAt)
      )
    )

  return payment && isOfPlan(payment) ? payment : undefined
}

// One purchase of this workspace, whatever became of it. The ID comes from the browser, so
// it can be any text.
export async function purchaseById(
  database: Reader,
  { workspaceId, purchaseId }: { workspaceId: string; purchaseId: string }
): Promise<PlanPayment | undefined> {
  const [payment] = isUuid(purchaseId)
    ? await database
        .select()
        .from(closingPayments)
        .where(
          and(belongsTo({ workspaceId }), eq(closingPayments.id, purchaseId))
        )
    : []

  return payment && isOfPlan(payment) ? payment : undefined
}

// The purchase somebody wants to change or pay, as long as it is not settled.
export async function openPayable(
  database: Reader,
  which: { workspaceId: string; purchaseId: string }
): Promise<PlanPayment> {
  const payment = await purchaseById(database, which)

  if (!payment) {
    throw workspaceNotFound()
  }

  if (payment.endedAt) {
    throw new EngineError("INVALID_STATE", planMessages.cannotBuy)
  }

  if (payment.settledAt) {
    throw new EngineError("INVALID_STATE", planMessages.paidAlready)
  }

  return payment
}

// What its students read when they are asked for a share of it.
export async function planWordsOf(
  database: Reader,
  { workspaceId, bought }: Pick<PlanPayment, "workspaceId" | "bought">
): Promise<ShareWords> {
  const [row] = await database
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))

  const about = { workspace: row!.name, pass: passName(passOf(bought)) }

  return {
    path: planPath(workspaceId),
    title: (share) =>
      `Your share of ${about.pass} for ${about.workspace} is ${share}`,
    asked: (told) => planShareAsked({ ...told, ...about }),
    reminder: (told) => planShareReminder({ ...told, ...about }),
  }
}
