import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { and, eq, isNotNull } from "drizzle-orm"

import { portfolios, type NotificationKind } from "@/db/schema"
import { changeMessages } from "@/lib/phase-changes"
import { portfolioPath } from "@/lib/project-paths"
import { tellPeople } from "@/server/projects/tell-people"
import type { InChange, Project } from "@/server/projects/with-project"
import {
  CLOSING_FEE_CHECK_ON,
  closingFeeOf,
} from "@/server/workspaces/closing-fee"

import { changePortfolio } from "./change-portfolio"
import { teamAndSupervisor } from "./create-portfolio"

type Told = Omit<InChange, "project"> & {
  project: Pick<Project, "id" | "name">
}

// The audit line and the lines in the bell of a page that was shared or made private.
async function tellMoved(
  { transaction, actor, project }: Told,
  {
    kind,
    title,
    from,
    to,
    now,
  }: {
    kind: NotificationKind
    title: string
    from: string
    to: string
    now: Date
  }
) {
  await writeAudit(
    transaction,
    {
      recordId: null,
      projectId: project.id,
      actor,
      action: "updated",
      at: now,
    },
    [{ field: "portfolio", oldValue: from, newValue: to }]
  )
  await tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to: await teamAndSupervisor(transaction, project.id),
      kind,
      title,
      path: portfolioPath(project.id),
    }
  )
}

// Opens the page to anyone with its link. Only the leader, and only once the closing
// fee is no longer owed. Its address is the one it always had. On a shared page it
// changes nothing.
export async function sharePortfolio({
  ctx,
  input: { projectId },
  now = new Date(),
  checkClosingFee = CLOSING_FEE_CHECK_ON,
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
  // For tests to turn the check on without changing production.
  checkClosingFee?: boolean
}): Promise<void> {
  await changePortfolio({ ctx, projectId, by: "leader" }, async (inside) => {
    const { transaction, actor, project, portfolio } = inside

    if (portfolio.sharedAt) {
      return
    }

    if (
      (await closingFeeOf(transaction, projectId, {
        checkOn: checkClosingFee,
      })) === "owed"
    ) {
      throw new EngineError("INVALID_STATE", changeMessages.closingFeeOwed)
    }

    await transaction
      .update(portfolios)
      .set({ sharedAt: now, sharedBy: actor })
      .where(eq(portfolios.id, portfolio.id))

    await tellMoved(inside, {
      kind: "portfolio_shared",
      title: `The portfolio page of ${project.name} is shared`,
      from: "private",
      to: "shared",
      now,
    })
  })
}

// Makes a shared page private again, inside the caller's transaction, and tells the
// team. Nothing happens to a private one. It checks nobody's rights: the caller does.
// The button Stop sharing uses it, and so does takeFeeBack, when a closing fee is
// refunded.
export async function stopSharingIn(
  transaction: Transaction,
  {
    actor,
    project,
    now = new Date(),
  }: { actor: string; project: Pick<Project, "id" | "name">; now?: Date }
): Promise<void> {
  const stopped = await transaction
    .update(portfolios)
    .set({ sharedAt: null, sharedBy: null })
    .where(
      and(eq(portfolios.projectId, project.id), isNotNull(portfolios.sharedAt))
    )
    .returning({ id: portfolios.id })

  if (stopped.length > 0) {
    await tellMoved(
      { transaction, actor, project },
      {
        kind: "portfolio_private",
        title: `The portfolio page of ${project.name} is private again`,
        from: "shared",
        to: "private",
        now,
      }
    )
  }
}

// Any student of the team, or its confirmed supervisor.
export async function stopSharing({
  ctx,
  input: { projectId },
  now,
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}): Promise<void> {
  await changePortfolio(
    { ctx, projectId, by: "team" },
    ({ transaction, actor, project }) =>
      stopSharingIn(transaction, { actor, project, now })
  )
}
