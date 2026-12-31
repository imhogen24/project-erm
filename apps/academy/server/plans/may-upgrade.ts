import type { ActionContext } from "@imhogen/engine/context"

import type { Workspace, WorkspaceRole } from "@/db/schema"
import { paidPlans } from "@/lib/plan-prices"
import { countedFor } from "@/server/closing-fee/payment-rows"
import { saysStudent } from "@/server/projects/create-project"

import { offerNow } from "./may-buy"
import { openPurchaseOf } from "./purchase-rows"
import { mayStartPurchase } from "./workspace-people"

// Whether the menu has Upgrade for this member: a student who may buy for the workspace,
// while a better plan than its own can be bought here and now, as the page Plan offers it.
// A supervisor never has it, not even in a workspace of their own. Every page of the app
// asks, so what needs no database comes first.
export async function mayUpgrade({
  ctx: { database, actor },
  input: { workspace, role },
  now = new Date(),
}: {
  ctx: ActionContext
  // As the actor's own list of workspaces has them.
  input: { workspace: Workspace; role: WorkspaceRole }
  now?: Date
}): Promise<boolean> {
  if (!paidPlans.some((plan) => offerNow(workspace, plan, now) === "buy")) {
    return false
  }

  const [isStudent, mayStart, payment] = await Promise.all([
    saysStudent(database, actor),
    mayStartPurchase(database, {
      workspaceId: workspace.id,
      personId: actor,
      role,
    }),
    openPurchaseOf(database, workspace.id),
  ])

  // Once money has counted for a purchase, no other can be started.
  return (
    isStudent &&
    mayStart &&
    (!payment || (await countedFor(database, payment.id)) === 0)
  )
}
