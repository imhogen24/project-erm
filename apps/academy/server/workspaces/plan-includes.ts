import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { workspaces } from "@/db/schema"

import { checkLimit, limitProblem, type Feature } from "./check-limit"

async function workspaceOf(database: Reader, workspaceId: string) {
  const [workspace] = await database
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))

  return workspace!
}

// Whether the plan of a workspace includes something now, to show it or not.
export const planIncludes = async (
  database: Reader,
  workspaceId: string,
  limit: Feature
): Promise<boolean> =>
  limitProblem({
    workspace: await workspaceOf(database, workspaceId),
    limit,
  }) === undefined

// Refuses, in the words people see, what the plan does not include now.
export async function assertPlanIncludes(
  database: Reader,
  workspaceId: string,
  limit: Feature
): Promise<void> {
  checkLimit({ workspace: await workspaceOf(database, workspaceId), limit })
}
