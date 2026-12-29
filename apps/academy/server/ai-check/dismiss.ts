import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"

import { aiSuggestions } from "@/db/schema"
import {
  heldTexts,
  screenCheckMessages,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { warningIdentity } from "@/lib/ai-warnings"
import {
  decide,
  holdPending,
  suggestionsOnRecord,
} from "@/server/ai/suggestions"
import { projectNotFound } from "@/server/projects/project-errors"
import { changeProject } from "@/server/projects/with-project"
import { holdChapterRecord } from "@/server/thesis/draft/chapter-record"

import {
  findingNow,
  findingsOn,
  isAppNote,
  isSameAppNote,
  namesMore,
} from "./app-notes"
import { assertOpenScreen, assertStudent } from "./check-screen"
import { readScreenForCheck } from "./read-screen"
import { storedIdentity } from "./warnings"

export type DismissScreenAiInput = {
  projectId: string
  toolId: string
  suggestionId: string
  // When what the page shows was saved. Left out, it is not compared.
  expectedUpdatedAt?: Date | null
}

// Dismisses a waiting warning or note on a screen of an open phase, or rejects new values.
// Nothing on the sheet changes.
export async function dismissScreenAi({
  ctx,
  input: { projectId, toolId, suggestionId, expectedUpdatedAt },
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

      // Nobody saves the screen until this is decided.
      const held = await holdChapterRecord(transaction, projectId, toolId)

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

      // The page reads itself again afterwards, and a sheet older than what is stored would
      // then look new.
      if (
        expectedUpdatedAt !== undefined &&
        expectedUpdatedAt?.getTime() !== held?.updatedAt.getTime()
      ) {
        throw new EngineError("INVALID_STATE", screenCheckMessages.stale)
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

      const log = (id: string, oldValue: "pending" | null) =>
        writeAudit(
          transaction,
          {
            recordId,
            projectId: project.id,
            actor,
            action: "updated",
            at: now,
          },
          [{ field: `suggestions.${id}`, oldValue, newValue: "rejected" }]
        )

      const reject = async (id: string, sentence?: string) => {
        await decide(
          transaction,
          { id, by: actor, now },
          { state: "rejected", sentence }
        )
        await log(id, "pending")
      }

      await reject(
        entry.id,
        identity === undefined
          ? undefined
          : (live?.sentence ?? entry.reason ?? undefined)
      )

      if (!isAppNote(entry)) {
        return
      }

      // The box shows one note of the app for all that say the same.
      for (const other of await suggestionsOnRecord(transaction, recordId)) {
        if (other.state === "pending" && isSameAppNote(other, entry)) {
          await reject(other.id)
        }
      }

      const finding = findingNow(entry, findingsOn(rule, read))

      // The student read what the app finds now, which may name more than the note did
      // when it was stored. That is dismissed too, so the next check does not say it again.
      if (finding && namesMore(entry, finding)) {
        const [added] = await transaction
          .insert(aiSuggestions)
          .values({
            ...entry,
            id: undefined,
            reason: finding.reason,
            held: { [finding.findingKey]: heldTexts(finding.named) },
            state: "rejected",
            decidedBy: actor,
            decidedAt: now,
          })
          .returning({ id: aiSuggestions.id })

        await log(added!.id, null)
      }
    }
  )
}
