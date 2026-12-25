import type { ActionContext } from "@imhogen/engine/context"
import { asc, eq } from "drizzle-orm"

import {
  workspaceMembers,
  workspaces,
  type Workspace,
  type WorkspaceRole,
} from "@/db/schema"

// The actor's own workspaces, in the order they joined them. Nobody can list
// another person's.
export async function listWorkspacesOf({
  ctx: { database, actor },
}: {
  ctx: ActionContext
}): Promise<{ workspace: Workspace; role: WorkspaceRole }[]> {
  return database
    .select({ workspace: workspaces, role: workspaceMembers.role })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.personId, actor))
    .orderBy(asc(workspaceMembers.joinedAt), asc(workspaces.id))
}
