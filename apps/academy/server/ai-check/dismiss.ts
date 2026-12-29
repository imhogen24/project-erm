import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"

import { heldTexts, type WorkbookAiCheck } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { warningIdentity } from "@/lib/ai-warnings"
import { decide, holdPending } from "@/server/ai/suggestions"
import { projectNotFound } from "@/server/projects/project-errors"
import { changeProject } from "@/server/projects/with-project"

import { assertOpenScreen, assertStudent } from "./check-screen"
import { readScreenForCheck } from "./read-screen"
import { storedIdentity } from "./warnings"

export type DismissScreenAiInput = {
  projectId: string
  toolId: string
  suggestionId: string
}

// Dismisses a waiting warning or note on a screen of an open phase, or rejects new values.
// Nothing on the sheet changes.
export async function dismissScreenAi({
  ctx,
  input: { projectId, toolId, suggestionId },
  checks,
  now = new Date(),
}: {
  ctx: ActionContext
  input: DismissScreenAiInput
  // Made-up rules, in tests.
  checks?: readonly WorkbookAiCheck[]
  now?: Date
}): Promise<void> {
  const resolved = screenAiCheckOf(toolId, checks)

  if (!resolved) {
    throw projectNotFound()
  }

  await changeProject(
    { ctx, projectId, allows: () => true },
    async ({ transaction, actor, project, roles }) => {
      assertStudent(roles)
      await assertOpenScreen(transaction, actor, { projectId, toolId })

      const { rule } = resolved

      const { recordId, screen, around } = await readScreenForCheck(
        transaction,
        { actor, project, rule }
      )

      if (!recordId) {
        throw projectNotFound()
      }

      const entry = await holdPending(transaction, {
        id: suggestionId,
        recordId,
      })

      const identity = storedIdentity(entry)

      // Its numbers may have changed since the check, and the person dismissed what the box
      // said.
      const live =
        identity === undefined
          ? undefined
          : rule.warnings
              ?.find({ values: screen.values, around })
              .find((each) => warningIdentity(each) === identity)

      // The same for a finding that follows the answers: what it names now.
      const finding =
        entry.source === "app" && identity === undefined
          ? rule
              .liveFindings?.({ values: screen.values, around })
              .find(
                ({ kind, findingKey }) =>
                  kind === entry.kind && findingKey in entry.held
              )
          : undefined

      await decide(
        transaction,
        { id: entry.id, by: actor, now },
        {
          state: "rejected",
          sentence:
            identity === undefined
              ? finding && heldTexts(finding.named)
              : (live?.sentence ?? entry.reason ?? undefined),
        }
      )
      await writeAudit(
        transaction,
        { recordId, projectId: project.id, actor, action: "updated", at: now },
        [
          {
            field: `suggestions.${entry.id}`,
            oldValue: "pending",
            newValue: "rejected",
          },
        ]
      )
    }
  )
}
