import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { wordsOfErrors } from "@imhogen/engine/records/error-words"
import {
  unsafeLockRecord,
  type ToolRecord,
} from "@imhogen/engine/records/record"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { ValidationError } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"

import { aiSuggestions, type AiSuggestion } from "@/db/schema"
import type { WorkbookAiCheck } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { screenSuggestionMessages as messages } from "@/lib/screen-suggestions"
import { markOnRecord } from "@/server/ai/lapse"
import { holdPending, suggestionsOnRecord } from "@/server/ai/suggestions"
import { saveScreen } from "@/server/phases/save-screen"
import {
  changeProject,
  openProject,
  type InProject,
} from "@/server/projects/with-project"

import { assertOpenScreen, assertStudent } from "./check-screen"
import { readScreenForCheck } from "./read-screen"
import {
  findingNow,
  isSameFinding,
  namesMore,
  screenNow,
  whyNotAccept,
  withAccepted,
  type ScreenNow,
} from "./suggestion-now"

export type OneOnScreen = {
  projectId: string
  toolId: string
  suggestionId: string
}

type Asked = {
  ctx: ActionContext
  input: OneOnScreen
  // The rules of workbooks made up by a test.
  checks?: readonly WorkbookAiCheck[]
  now?: Date
}

type InSuggestion = {
  inside: InProject
  record: ToolRecord
  suggestion: AiSuggestion
  // The screen as it is now. Undefined for one that has no rules any more.
  screen: ScreenNow | undefined
}

const notThere = () =>
  new EngineError("NOT_FOUND", "This suggestion is not there.")

// The gate for both decisions: a student, a phase that is open, and a suggestion of this
// very screen that nobody decided. The project, the phase and the record are held in the
// order a save holds them, and the suggestion last.
async function changeOnScreen(
  { ctx, input, checks }: Asked,
  change: (inside: InSuggestion) => Promise<void>
): Promise<void> {
  const { projectId, toolId, suggestionId } = input

  // Before anything is held. The change itself asks again.
  assertStudent((await openProject({ ctx, input: { projectId } })).roles)

  await changeProject(
    { ctx, projectId, allows: () => true },
    async (inside) => {
      const { transaction, actor, project, roles } = inside

      assertStudent(roles)
      await assertOpenScreen(transaction, actor, input)

      const recordId = await currentRecordId(transaction, projectId, toolId)

      if (!recordId) {
        throw notThere()
      }

      const record = await unsafeLockRecord(transaction, recordId)

      const suggestion = await holdPending(transaction, {
        id: suggestionId,
        recordId,
      })

      // A draft of a chapter waits on a record too, and is not decided here.
      if (suggestion.kind === null) {
        throw notThere()
      }

      const resolved = screenAiCheckOf(toolId, checks)

      await change({
        inside,
        record,
        suggestion,
        screen:
          resolved &&
          screenNow(
            resolved,
            await readScreenForCheck(transaction, {
              actor,
              project,
              rule: resolved.rule,
            })
          ),
      })
    }
  )
}

const inRecord = ({ transaction, actor, project }: InProject) => ({
  transaction,
  actor,
  projectId: project.id,
})

// Puts what was suggested into the answers there are now, in the student's name, through
// the same code as a typed save. The values come from the app's own table, never from the
// caller.
export async function acceptOnScreen(asked: Asked): Promise<void> {
  const { input, now = new Date() } = asked
  const { projectId, toolId } = input

  await changeOnScreen(
    asked,
    async ({ inside, record, suggestion, screen }) => {
      if (suggestion.mode !== "change" || !screen) {
        throw new EngineError("INVALID_STATE", messages.onlyNote)
      }

      const why = whyNotAccept(suggestion, screen)

      if (why) {
        throw new EngineError("INVALID_STATE", why)
      }

      const values = withAccepted(record.payload, suggestion, screen)

      try {
        await saveScreen({
          ctx: { database: inside.transaction, actor: inside.actor },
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

      await markOnRecord(
        inRecord(inside),
        { id: suggestion.id, recordId: record.id },
        { state: "accepted", row: suggestion.rowId },
        now
      )
    }
  )
}

// Takes a change or a note off the list. No answer changes.
export async function rejectOnScreen(asked: Asked): Promise<void> {
  const { now = new Date() } = asked

  await changeOnScreen(
    asked,
    async ({ inside, record, suggestion, screen }) => {
      const reject = (id: string) =>
        markOnRecord(
          inRecord(inside),
          { id, recordId: record.id },
          { state: "rejected" },
          now
        )

      await reject(suggestion.id)

      if (suggestion.source !== "app") {
        return
      }

      // The box shows one note of the app for all that say the same.
      for (const other of await suggestionsOnRecord(
        inside.transaction,
        record.id
      )) {
        if (other.state === "pending" && isSameFinding(other, suggestion)) {
          await reject(other.id)
        }
      }

      const finding = screen && findingNow(suggestion, screen)

      // The student read what the app finds now, which may name more than the note did
      // when it was stored. That is dismissed too, so the next check does not say it again.
      if (finding && namesMore(suggestion, finding)) {
        await inside.transaction.insert(aiSuggestions).values({
          ...suggestion,
          id: undefined,
          reason: finding.reason,
          held: { [finding.findingKey]: JSON.stringify(finding.named) },
          state: "rejected",
          decidedBy: inside.actor,
          decidedAt: now,
        })
      }
    }
  )
}
