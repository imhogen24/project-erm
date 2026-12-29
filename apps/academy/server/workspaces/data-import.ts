import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projectDetails, workspaces } from "@/db/schema"
import { projectNotFound } from "@/server/projects/project-errors"

import { checkLimit, limitsOf } from "./check-limit"

async function workspaceOf(database: Reader, projectId: string) {
  const [workspace] = await database
    .select({
      plan: workspaces.plan,
      planEndsOn: workspaces.planEndsOn,
      ownLimits: workspaces.ownLimits,
    })
    .from(projectDetails)
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .where(eq(projectDetails.projectId, projectId))

  return workspace
}

// Whether the plan of a project's workspace includes Import data, for its button.
export async function includesImport(
  database: Reader,
  projectId: string
): Promise<boolean> {
  const workspace = await workspaceOf(database, projectId)

  return workspace !== undefined && limitsOf(workspace).dataImport
}

// The same for the import itself, which throws the refusal people read.
export async function requireImport(
  database: Reader,
  projectId: string
): Promise<void> {
  const workspace = await workspaceOf(database, projectId)

  if (!workspace) {
    throw projectNotFound()
  }

  checkLimit({ workspace, limit: "dataImport" })
}
