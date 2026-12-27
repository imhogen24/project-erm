import { getApp, isClientRole } from "../app/app-definition"
import type { Transaction } from "../db"
import { roleAllows } from "../permissions/permissions"
import type { AppRole } from "../register"

// The roles a person may comment as on a tool: those they hold on the project
// that may open it. The app's client role is never one: the team's comments
// are the team's own.
export function commentingRoles(
  held: readonly AppRole[],
  toolId: string
): AppRole[] {
  return held.filter(
    (role) => !isClientRole(role) && roleAllows([role], toolId, "read")
  )
}

// Whether someone holding these roles may read the team's comments on a tool,
// and write them unless the app refuses it (`commentRefusal`).
export function mayComment(held: readonly AppRole[], toolId: string): boolean {
  return commentingRoles(held, toolId).length > 0
}

// Why a person who reads the comments on a tool may not write or resolve one,
// in the app's own words. Undefined when they may.
export async function whyNoComment(
  database: Pick<Transaction, "select">,
  actor: string,
  record: { projectId: string; toolId: string }
): Promise<string | undefined> {
  return getApp().commentRefusal?.(database, actor, record)
}
