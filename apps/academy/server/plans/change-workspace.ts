import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"

import type { Workspace } from "@/db/schema"
import { planMessages } from "@/lib/plan-page"
import { lockWorkspace } from "@/server/closing-fee/payment-owner"
import { withWorkspace } from "@/server/workspaces/with-workspace"

import { mayStartPurchase } from "./workspace-people"

export const refuse = (message: string) =>
  new EngineError("INVALID_STATE", message)

// The gate for whoever starts or changes a purchase: the owner, or the leader of an active
// project. For somebody who is no member there is no such workspace.
export async function assertMayStart(
  database: Reader & ActionContext["database"],
  { workspaceId, actor }: { workspaceId: string; actor: string }
): Promise<void> {
  const { role } = await withWorkspace({
    ctx: { database, actor },
    input: { workspaceId },
  })

  if (
    !(await mayStartPurchase(database, { workspaceId, personId: actor, role }))
  ) {
    throw new EngineError("FORBIDDEN", planMessages.mayNotStart)
  }
}

// Runs a change of a workspace's purchase as one of its members, with the workspace held,
// so two of them are made one after the other.
export async function changeWorkspace<Result>(
  {
    ctx: { database, actor },
    workspaceId,
    starts = false,
  }: {
    ctx: ActionContext
    workspaceId: string
    // Only whoever may start a purchase.
    starts?: boolean
  },
  change: (inside: {
    transaction: Transaction
    actor: string
    workspace: Workspace
  }) => Promise<Result>
): Promise<Result> {
  return database.transaction(async (transaction) => {
    // Before the lock, so nobody outside can hold a workspace.
    await (starts
      ? assertMayStart(transaction, { workspaceId, actor })
      : withWorkspace({
          ctx: { database: transaction, actor },
          input: { workspaceId },
        }))

    const workspace = await lockWorkspace(transaction, workspaceId)

    return change({ transaction, actor, workspace })
  })
}
