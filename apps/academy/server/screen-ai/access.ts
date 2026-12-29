import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projectDetails, workspaces, type Role } from "@/db/schema"
import { canAskAi } from "@/server/ai/ai-mode"
import {
  helpsFromOutside,
  isStudentRole,
} from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { limitsOf } from "@/server/workspaces/check-limit"

// Who sees screen AI warnings/notes, who can dismiss them, and who gets Check with AI.
// - Student (any student role): sees, dismisses, and asks when plan includes aiHelpers & AI is on.
// - Confirmed supervisor, co-supervisor, association mentor: sees without buttons.
// - Observer, unconfirmed supervisor, client: sees nothing.

export async function includesAiHelpers(
  database: Reader,
  projectId: string
): Promise<boolean> {
  const [workspace] = await database
    .select({
      plan: workspaces.plan,
      planEndsOn: workspaces.planEndsOn,
      ownLimits: workspaces.ownLimits,
    })
    .from(projectDetails)
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .where(eq(projectDetails.projectId, projectId))

  return workspace !== undefined && limitsOf(workspace).aiHelpers
}

export type ScreenAiRights = {
  maySee: boolean
  mayDecide: boolean
  mayAsk: boolean
}

export async function screenAiRights(
  database: Reader,
  {
    projectId,
    actor,
    roles,
    isPhaseOpen,
    isProjectActive,
    hasRules,
  }: {
    projectId: string
    actor: string
    roles: readonly Role[]
    isPhaseOpen: boolean
    isProjectActive: boolean
    hasRules: boolean
  }
): Promise<ScreenAiRights> {
  if (!hasRules || !isPhaseOpen || !isProjectActive) {
    return { maySee: false, mayDecide: false, mayAsk: false }
  }

  const isStudent = roles.some(isStudentRole)

  if (isStudent) {
    const mayAsk = canAskAi() && (await includesAiHelpers(database, projectId))

    return { maySee: true, mayDecide: true, mayAsk }
  }

  const supervises =
    roles.includes("SUP") &&
    (await isConfirmedSupervisor(database, { projectId, personId: actor }))

  const maySee = supervises || roles.some(helpsFromOutside)

  return { maySee, mayDecide: false, mayAsk: false }
}
