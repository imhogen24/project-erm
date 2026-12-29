import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"

import { aiSuggestions } from "@/db/schema"
import type { WorkbookAiCheck } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { warningIdentity } from "@/lib/ai-warnings"
import {
  decide,
  holdPending,
  suggestionsOnRecord,
} from "@/server/ai/suggestions"
import { projectNotFound } from "@/server/projects/project-errors"
import { changeProject } from "@/server/projects/with-project"

import { assertOpenScreen, assertStudent } from "./check-screen"
import { readScreenForCheck } from "./read-screen"
import {
  findingNow,
  isSameFinding,
  namesMore,
  screenNow,
} from "./suggestion-now"
import { storedIdentity } from "./warnings"

export type DismissScreenAiInput = {
  projectId: string
  toolId: string
  suggestionId: string
}

// Dismisses a waiting warning or note on a screen of an open phase, or rejects a change.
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

      const read = await readScreenForCheck(transaction, {
        actor,
        project,
        rule,
      })

      const { recordId, screen, around } = read

      if (!recordId) {
        throw projectNotFound()
      }

      const entry = await holdPending(transaction, {
        id: suggestionId,
        recordId,
      })

      // A draft of a chapter waits on a record too, and is not decided here.
      if (entry.kind === null) {
        throw new EngineError("NOT_FOUND", "This suggestion is not there.")
      }

      const identity = storedIdentity(entry)

      // Its numbers may have changed since the check, and the person dismissed what the box
      // said.
      const live =
        identity === undefined
          ? undefined
          : rule.warnings
              ?.find({ values: screen.values, around })
              .find((each) => warningIdentity(each) === identity)

      const reject = async (id: string, sentence?: string) => {
        await decide(
          transaction,
          { id, by: actor, now },
          { state: "rejected", sentence }
        )
        await writeAudit(
          transaction,
          {
            recordId,
            projectId: project.id,
            actor,
            action: "updated",
            at: now,
          },
          [
            {
              field: `suggestions.${id}`,
              oldValue: "pending",
              newValue: "rejected",
            },
          ]
        )
      }

      await reject(
        entry.id,
        identity === undefined
          ? undefined
          : (live?.sentence ?? entry.reason ?? undefined)
      )

      if (entry.source !== "app" || identity !== undefined) {
        return
      }

      // The box shows one note of the app for all that say the same.
      for (const other of await suggestionsOnRecord(transaction, recordId)) {
        if (other.state === "pending" && isSameFinding(other, entry)) {
          await reject(other.id)
        }
      }

      const finding = findingNow(entry, screenNow(resolved, read))

      // The student read what the app finds now, which may name more than the note did
      // when it was stored. That is dismissed too, so the next check does not say it again.
      if (finding && namesMore(entry, finding)) {
        await transaction.insert(aiSuggestions).values({
          ...entry,
          id: undefined,
          reason: finding.reason,
          held: { [finding.findingKey]: JSON.stringify(finding.named) },
          state: "rejected",
          decidedBy: actor,
          decidedAt: now,
        })
      }
    }
  )
}
