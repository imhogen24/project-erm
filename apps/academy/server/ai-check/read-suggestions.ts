import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { getTool } from "@imhogen/engine/tools/registry"

import type { WorkbookAiCheck } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import type { ShownScreenSuggestion } from "@/lib/screen-suggestions"
import { canAskAi } from "@/server/ai/ai-mode"
import { suggestionsOnRecord } from "@/server/ai/suggestions"
import { phaseOfTool } from "@/server/phases/read-phases"
import {
  helpsFromOutside,
  isStudentRole,
} from "@/server/projects/project-people"
import { openProject, type OpenedProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { planIncludes } from "@/server/workspaces/plan-includes"

import { readScreenForCheck } from "./read-screen"
import { allShownNow, screenNow } from "./suggestion-now"

export type ScreenSuggestions = {
  waiting: ShownScreenSuggestion[]
  // Only a student decides.
  mayDecide: boolean
  // The names of the other screens a check sends, for the button. Undefined where there
  // is no button.
  sends?: string[]
}

// Those who follow the work closely see what waits: the students, the confirmed
// supervisor, a co-supervisor and an association's mentor.
const seesWaiting = async (
  database: Reader,
  actor: string,
  { project, roles }: OpenedProject
) =>
  roles.some((role) => isStudentRole(role) || helpsFromOutside(role)) ||
  (roles.includes("SUP") &&
    (await isConfirmedSupervisor(database, {
      projectId: project.id,
      personId: actor,
    })))

// What the page of a screen shows of the AI: the suggestions that wait, and whether this
// person may ask for more. Nothing of it while the phase is not open.
export async function readScreenSuggestions({
  ctx: { database, actor },
  input: { projectId, toolId },
  checks,
}: {
  ctx: ActionContext
  input: { projectId: string; toolId: string }
  // The rules of workbooks made up by a test.
  checks?: readonly WorkbookAiCheck[]
}): Promise<ScreenSuggestions> {
  const none = { waiting: [], mayDecide: false }
  const resolved = screenAiCheckOf(toolId, checks)

  if (!resolved) {
    return none
  }

  // At one moment, so a suggestion is never compared with answers of another.
  return database.transaction(
    async (transaction) => {
      const opened = await openProject({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const { project, details, roles } = opened
      const phase = await phaseOfTool(transaction, projectId, toolId)

      if (
        project.status !== "active" ||
        phase?.state !== "open" ||
        !(await seesWaiting(transaction, actor, opened))
      ) {
        return none
      }

      const isStudent = roles.some(isStudentRole)

      const maySend =
        isStudent &&
        canAskAi() &&
        (await planIncludes(transaction, details.workspaceId, "aiHelpers"))

      const recordId = await currentRecordId(transaction, projectId, toolId)

      const pending = recordId
        ? (await suggestionsOnRecord(transaction, recordId)).filter(
            ({ state }) => state === "pending"
          )
        : []

      return {
        waiting:
          pending.length === 0
            ? []
            : allShownNow(
                pending,
                screenNow(
                  resolved,
                  await readScreenForCheck(transaction, {
                    actor,
                    project,
                    rule: resolved.rule,
                  })
                )
              ),
        mayDecide: isStudent,
        ...(maySend && {
          sends: (resolved.rule.otherScreens ?? []).map(
            (other) => getTool(other.toolId)?.name ?? other.toolId
          ),
        }),
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
