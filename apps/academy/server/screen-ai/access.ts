import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"

import { screenSuggestionMessages } from "@/lib/screen-ai/suggestions"
import { canAskAi } from "@/server/ai/ai-mode"
import { phaseOfTool } from "@/server/phases/read-phases"
import {
  helpsFromOutside,
  isStudentRole,
} from "@/server/projects/project-people"
import { openProject, type OpenedProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { planIncludes } from "@/server/workspaces/plan-includes"

import { hasScreenRules } from "./registry"

export type ScreenAiAccess = {
  isStudent: boolean
  // Students, confirmed supervisors, co-supervisors and association mentors see waiting
  // suggestions. Observers, unconfirmed supervisors and clients do not.
  maySee: boolean
  // Only students decide suggestions, while the phase is open and project is active.
  mayDecide: boolean
  // Only students on Studio AI (aiHelpers), while the phase is open, project is active,
  // this screen has rules, and AI is connected.
  mayAsk: boolean
}

export function assertScreenStudent(isStudent: boolean) {
  if (!isStudent) {
    throw new EngineError("FORBIDDEN", screenSuggestionMessages.onlyStudents)
  }
}

export async function screenAiAccessOf(
  database: Reader,
  {
    opened,
    actor,
    toolId,
  }: {
    opened: Pick<OpenedProject, "project" | "details" | "roles">
    actor: string
    toolId: string
  }
): Promise<ScreenAiAccess> {
  const { project, details, roles } = opened
  const isStudent = roles.some(isStudentRole)

  const supervises =
    !isStudent &&
    roles.includes("SUP") &&
    (await isConfirmedSupervisor(database, {
      projectId: project.id,
      personId: actor,
    }))

  const maySee = isStudent || roles.some(helpsFromOutside) || supervises

  if (!hasScreenRules(toolId)) {
    return { isStudent, maySee: false, mayDecide: false, mayAsk: false }
  }

  const phase = await phaseOfTool(database, project.id, toolId)
  const isOpen = project.status === "active" && phase?.state === "open"
  const mayDecide = isStudent && isOpen

  const mayAsk =
    mayDecide &&
    canAskAi() &&
    (await planIncludes(database, details.workspaceId, "aiHelpers"))

  return { isStudent, maySee, mayDecide, mayAsk }
}

export async function readScreenAiAccess(
  ctx: ActionContext,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<ScreenAiAccess> {
  const opened = await openProject({
    ctx,
    input: { projectId },
  })

  return screenAiAccessOf(ctx.database, { opened, actor: ctx.actor, toolId })
}
