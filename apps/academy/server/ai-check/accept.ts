import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { wordsOfErrors } from "@imhogen/engine/records/error-words"
import { unsafeLockRecord } from "@imhogen/engine/records/record"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { ValidationError } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"

import {
  screenCheckMessages as messages,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { decide, holdPending } from "@/server/ai/suggestions"
import { saveScreen } from "@/server/phases/save-screen"
import { projectNotFound } from "@/server/projects/project-errors"
import { changeProject } from "@/server/projects/with-project"

import { assertOpenScreen, assertStudent } from "./check-screen"
import type { DismissScreenAiInput } from "./dismiss"
import { readScreenForCheck } from "./read-screen"
import { screenNow, whyNotAccept, withAccepted } from "./suggestion-now"

// Puts what was suggested into the answers there are now, in the student's name, through
// the same code as a typed save. The values come from the app's own table, never from the
// caller. The project, the phase and the record are held in the order a save holds them,
// and the suggestion last.
export async function acceptScreenAi({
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

      const recordId = await currentRecordId(transaction, projectId, toolId)

      if (!recordId) {
        throw projectNotFound()
      }

      const record = await unsafeLockRecord(transaction, recordId)

      const entry = await holdPending(transaction, {
        id: suggestionId,
        recordId,
      })

      // A draft of a chapter waits on a record too, and is not decided here.
      if (entry.kind === null) {
        throw new EngineError("NOT_FOUND", "This suggestion is not there.")
      }

      if (entry.mode !== "change") {
        throw new EngineError("INVALID_STATE", messages.onlyNote)
      }

      const screen = screenNow(
        resolved,
        await readScreenForCheck(transaction, {
          actor,
          project,
          rule: resolved.rule,
        })
      )

      const why = whyNotAccept(entry, screen)

      if (why) {
        throw new EngineError("INVALID_STATE", why)
      }

      const values = withAccepted(record.payload, entry, screen)

      try {
        await saveScreen({
          ctx: { database: transaction, actor },
          input: {
            projectId,
            toolId,
            values,
            expectedUpdatedAt: record.updatedAt,
          },
        })
      } catch (error) {
        if (!(error instanceof ValidationError)) {
          throw error
        }

        const [first] = error.errors

        const [name] = wordsOfErrors(
          getTool(toolId)?.fields ?? [],
          values,
          error.errors
        )

        // In the words of the sheet, not by the keys of its fields.
        throw new EngineError("INVALID_INPUT", `${name}: ${first?.message}`)
      }

      await decide(
        transaction,
        { id: entry.id, by: actor, now },
        { state: "accepted", row: entry.rowId }
      )
      await writeAudit(
        transaction,
        { recordId, projectId, actor, action: "updated", at: now },
        [
          {
            field: `suggestions.${entry.id}`,
            oldValue: "pending",
            newValue: { state: "accepted", row: entry.rowId },
          },
        ]
      )
    }
  )
}
