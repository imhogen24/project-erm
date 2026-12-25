import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq } from "drizzle-orm"

import type { Plan } from "@/db/plans"
import {
  workspaceMembers,
  workspaces,
  type Workspace,
  type WorkspaceRole,
} from "@/db/schema"

import { checkLimit, planInForce, type Feature } from "./check-limit"
import { workspaceNotFound } from "./workspace-errors"

type Entry = {
  workspaceId: string
  // The roles that may enter. Left out, every member may.
  roles?: readonly WorkspaceRole[]
  // What the workspace's plan must include.
  feature?: Feature
}

// The one gate for every page and action inside a workspace. The actor is the
// signed-in person. Someone who is not in the workspace is refused exactly as
// if it did not exist, and before the role or the plan is looked at, so the
// answer never says that it does.
export async function withWorkspace({
  ctx: { database, actor },
  input: { workspaceId, roles, feature },
}: {
  ctx: ActionContext
  input: Entry
}): Promise<{ workspace: Workspace; role: WorkspaceRole; plan: Plan }> {
  // The id comes from the address, so it can be any text.
  if (!isUuid(workspaceId)) {
    throw workspaceNotFound()
  }

  const [found] = await database
    .select({ workspace: workspaces, role: workspaceMembers.role })
    .from(workspaces)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaces.id),
        eq(workspaceMembers.personId, actor)
      )
    )
    .where(eq(workspaces.id, workspaceId))

  if (!found) {
    throw workspaceNotFound()
  }

  if (roles && !roles.includes(found.role)) {
    throw new EngineError(
      "FORBIDDEN",
      `Only the workspace's ${roles.join(" or ")} can do this.`
    )
  }

  if (feature) {
    checkLimit({ workspace: found.workspace, limit: feature })
  }

  return { ...found, plan: planInForce(found.workspace) }
}
