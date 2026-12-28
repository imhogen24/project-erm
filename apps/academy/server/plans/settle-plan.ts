import type { Transaction } from "@imhogen/engine/audit"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notify } from "@imhogen/engine/notifications/notifications"
import { and, eq, isNull } from "drizzle-orm"

import { plans } from "@/db/plans"
import { closingPayments, projectDetails } from "@/db/schema"
import { planPath } from "@/lib/plan-page"
import { lastDayOf, passOf } from "@/lib/plan-passes"
import { dayOf } from "@/lib/project-calendar"
import { clearAsks } from "@/server/closing-fee/ask-shares"
import {
  lockWorkspace,
  type PlanPayment,
} from "@/server/closing-fee/payment-owner"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

import { planNow } from "./may-buy"
import { membersOf } from "./workspace-people"

// Puts a workspace on the plan it has paid, inside the transaction that recorded the last
// money and holds the workspace. The day of `now` is the first day. The payment keeps the
// plan and its last day from before and after, and every member hears of it. One that is
// settled or has ended stays as it is. It checks nobody's rights: the caller does.
export async function settlePlan(
  transaction: Transaction,
  { payment, actor, now }: { payment: PlanPayment; actor: string; now: Date }
): Promise<void> {
  const { workspaceId } = payment
  const workspace = await lockWorkspace(transaction, workspaceId)
  const pass = passOf(payment.bought)
  const day = dayOf(now)
  const endsOn = lastDayOf(pass, { day, now: planNow(workspace, now) })

  const settled = await transaction
    .update(closingPayments)
    .set({
      settledAt: now,
      settledHow: "paid",
      planBefore: workspace.plan,
      planEndsOnBefore: workspace.planEndsOn,
      planAfter: pass.plan,
      planEndsOnAfter: endsOn,
    })
    .where(
      and(
        eq(closingPayments.id, payment.id),
        isNull(closingPayments.settledAt),
        isNull(closingPayments.endedAt)
      )
    )
    .returning({ id: closingPayments.id })

  if (settled.length === 0) {
    return
  }

  await setWorkspacePlan({
    ctx: { database: transaction, actor },
    input: { workspaceId, plan: pass.plan, endsOn },
  })
  await clearAsks(transaction, { workspaceId })

  // Mark any open closing-fee share requests on this workspace's projects as read too,
  // since the paid plan covers their closing fees. Updates notifications only.
  const openFees = await transaction
    .select({ projectId: closingPayments.projectId })
    .from(closingPayments)
    .innerJoin(
      projectDetails,
      eq(projectDetails.projectId, closingPayments.projectId)
    )
    .where(
      and(
        eq(projectDetails.workspaceId, workspaceId),
        isNull(closingPayments.settledAt),
        isNull(closingPayments.endedAt)
      )
    )

  for (const { projectId } of openFees) {
    if (projectId) {
      await clearAsks(transaction, { projectId })
    }
  }

  await notify(transaction, {
    personIds: await membersOf(transaction, workspaceId),
    kind: "plan_started",
    title: `${workspace.name} is on ${plans[pass.plan].name} until ${shownDay(endsOn)}`,
    path: planPath(workspaceId),
  })
}
