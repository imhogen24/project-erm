import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"

import type { AiSuggestion } from "@/db/schema"
import { screenAiRulesFor } from "@/lib/ai-rules"
import {
  screenAiMessages,
  type ScreenAiRules,
  type ScreenWarningsInput,
} from "@/lib/screen-ai/types"
import { warningIdentity } from "@/lib/screen-ai/warnings"
import { decide, holdPending } from "@/server/ai/suggestions"
import { isStudentRole } from "@/server/projects/project-people"
import { changeProject } from "@/server/projects/with-project"
import { holdChapterRecord } from "@/server/thesis/draft/chapter-record"

import { readOpenScreen } from "./open-screen"

export type DismissScreenAiInput = {
  projectId: string
  toolId: string
  suggestionId: string
}

// What a warning says of the answers as they are now. Its numbers may have changed since
// the check, and the person dismissed what the box said.
function sentenceNow(
  { kind, warningKey, placeData, sentence }: AiSuggestion,
  rules: ScreenAiRules | undefined,
  shown: ScreenWarningsInput
): string | undefined {
  if (!rules || !kind || !warningKey || !placeData) {
    return undefined
  }

  const identity = warningIdentity({ kind, place: placeData, key: warningKey })

  return (
    rules.warnings(shown).find((each) => warningIdentity(each) === identity)
      ?.sentence ??
    sentence ??
    undefined
  )
}

// Dismisses a waiting warning or note on a screen of an open phase.
// Only a student on the project may dismiss; nothing on the sheet changes.
export async function dismissScreenAi({
  ctx,
  input: { projectId, toolId, suggestionId },
  now = new Date(),
  rulesOverride,
}: {
  ctx: ActionContext
  input: DismissScreenAiInput
  now?: Date
  rulesOverride?: ScreenAiRules
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project, roles } = inside

    if (!roles.some(isStudentRole)) {
      throw new EngineError("FORBIDDEN", screenAiMessages.onlyStudents)
    }

    const { values, around } = await readOpenScreen(inside, toolId)

    const record = await holdChapterRecord(transaction, project.id, toolId)

    const entry =
      record &&
      (await holdPending(transaction, {
        id: suggestionId,
        recordId: record.id,
      }))

    // A draft of a chapter is accepted or rejected, never dismissed.
    if (!entry || entry.entryKind === "suggestion") {
      throw new EngineError("NOT_FOUND", "This suggestion is not there.")
    }

    await decide(
      transaction,
      { id: entry.id, by: actor, now },
      {
        state: "dismissed",
        sentence:
          entry.entryKind === "warning"
            ? sentenceNow(entry, rulesOverride ?? screenAiRulesFor(toolId), {
                values,
                around,
              })
            : undefined,
      }
    )

    await writeAudit(
      transaction,
      {
        recordId: null,
        projectId: project.id,
        actor,
        action: "updated",
        at: now,
      },
      [
        {
          field: `screen.${toolId}.ai.${entry.id}`,
          oldValue: "pending",
          newValue: "dismissed",
        },
      ]
    )
  })
}
