import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError } from "@imhogen/engine/errors"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { wordsOfErrors } from "@imhogen/engine/records/error-words"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { ValidationError } from "@imhogen/engine/records/validate"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import {
  screenCheckMessages,
  type ScreenAiCheck,
  type ScreenProposal,
} from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import {
  applyScreenSuggestion,
  screenSuggestionMessages,
  screenTextIn,
  whyNotAcceptScreen,
} from "@/lib/ai-suggestions-shown"
import { tableOf } from "@/lib/gate"
import { decide, holdPending } from "@/server/ai/suggestions"
import { saveScreen } from "@/server/phases/save-screen"
import { openProject, type Project } from "@/server/projects/with-project"
import { holdChapterRecord } from "@/server/thesis/draft/chapter-record"

import { assertOpenScreen, assertStudent } from "./check-screen"
import { targetRowIdsOf } from "./checks"
import type { DismissScreenAiInput } from "./dismiss"
import { snapshotOfScreen } from "./material"
import { proposalOf } from "./proposals"
import { readScreenForCheck } from "./read-screen"

export class StaleScreenAcceptError extends EngineError {
  constructor() {
    super("INVALID_STATE", screenCheckMessages.stale)
  }
}

// Removes system-filled, inherited and read-only fields before passing values back
// through `saveScreen`, matching what `RecordForm` sends on a typed save.
function sendablePayload(
  tool: ToolDefinition,
  payload: JsonObject
): JsonObject {
  const skipped = new Set(
    tool.fields
      .filter(
        (field) =>
          field.inherited ||
          field.systemFilled ||
          (field.type === "table" && field.readOnly)
      )
      .map((field) => field.key)
  )

  return Object.fromEntries(
    Object.entries(payload).flatMap(([key, value]) => {
      if (skipped.has(key) || value === null || value === "") {
        return []
      }

      const field = tool.fields.find((each) => each.key === key)

      if (field?.type === "table" && Array.isArray(value)) {
        const systemCols = new Set(
          field.columns.filter((col) => col.systemFilled).map((col) => col.key)
        )

        const cleaned = tableOf({ [key]: value }, key).map((row) =>
          Object.fromEntries(
            Object.entries(row).filter(([col]) => !systemCols.has(col))
          )
        )

        return [[key, cleaned]]
      }

      return [[key, value]]
    })
  )
}

// Whether each row the new values name is still there, which may be on another screen.
async function namesRowsThere(
  transaction: Transaction,
  {
    actor,
    project,
    rule,
  }: { actor: string; project: Project; rule: ScreenAiCheck },
  { tableKey, cells }: ScreenProposal
): Promise<boolean> {
  const { rowLinks = {} } =
    (tableKey === "" ? rule.fields : rule.tables?.[tableKey]) ?? {}

  const linked = Object.entries(cells).flatMap(([cell, value]) => {
    const sources = rowLinks[cell]

    return sources ? [{ sources, value }] : []
  })

  if (linked.length === 0) {
    return true
  }

  const { screen, otherScreens } = await readScreenForCheck(transaction, {
    actor,
    project,
    rule,
  })

  const { sent } = snapshotOfScreen({ screen, otherScreens, rule })

  return linked.every(({ sources, value }) => {
    const { ids, multiple } = targetRowIdsOf(sources, sent)

    return (multiple ? picksOf(value) : [value]).every((id) => ids.has(id))
  })
}

// What a save refuses, in the words of the sheet and not by the keys of its fields.
function inWords(error: Error, tool: ToolDefinition, values: JsonObject) {
  if (!(error instanceof ValidationError)) {
    return error
  }

  const [first] = error.errors
  const [name] = wordsOfErrors(tool.fields, values, error.errors)

  return new EngineError("INVALID_INPUT", `${name}: ${first?.message}`)
}

// Accepts a pending screen suggestion, applying ONLY the values stored in `ai_suggestions`
// through `saveScreen` in one transaction with marking the suggestion accepted.
export async function acceptScreenSuggestion({
  ctx: { database, actor },
  input: { projectId, toolId, suggestionId, expectedUpdatedAt },
  now = new Date(),
}: {
  ctx: ActionContext
  input: DismissScreenAiInput & { expectedUpdatedAt: Date | null }
  now?: Date
}): Promise<ToolRecord> {
  const tool = getTool(toolId)
  const resolved = screenAiCheckOf(toolId)

  if (!tool || !resolved) {
    throw new EngineError("NOT_FOUND", "This suggestion is not there.")
  }

  return database.transaction(async (transaction) => {
    const opened = await openProject({
      ctx: { database: transaction, actor },
      input: { projectId },
    })

    assertStudent(opened.roles)

    // Lock project (key share) and phase (share) first, matching saveScreen lock order.
    await assertOpenScreen(transaction, actor, { projectId, toolId })

    const record = await holdChapterRecord(transaction, projectId, toolId)

    if (!record) {
      throw new EngineError("NOT_FOUND", "This suggestion is not there.")
    }

    // Lock the suggestion row so two students accepting at once serialize cleanly.
    const suggestion = await holdPending(transaction, {
      id: suggestionId,
      recordId: record.id,
    })

    if (suggestion.mode === "note") {
      throw new EngineError(
        "INVALID_STATE",
        screenSuggestionMessages.cannotAcceptNote
      )
    }

    if (record.updatedAt.getTime() !== (expectedUpdatedAt?.getTime() ?? null)) {
      throw new StaleScreenAcceptError()
    }

    const currentPayload = record.payload
    const proposal = proposalOf(tool, resolved.rule, suggestion)
    const stop = whyNotAcceptScreen(proposal, currentPayload)

    if (stop) {
      throw new EngineError("INVALID_STATE", stop)
    }

    const { project } = opened
    const { rule } = resolved

    if (
      !(await namesRowsThere(transaction, { actor, project, rule }, proposal))
    ) {
      throw new EngineError("INVALID_STATE", screenSuggestionMessages.linkGone)
    }

    const applied = applyScreenSuggestion(
      sendablePayload(tool, currentPayload),
      proposal
    )

    const saved = await saveScreen({
      ctx: { database: transaction, actor },
      input: {
        projectId,
        toolId,
        values: applied.values,
        expectedUpdatedAt: record.updatedAt,
      },
    }).catch((error: Error) => {
      throw inWords(error, tool, applied.values)
    })

    let acceptedRow = applied.acceptedRow

    if (proposal.addition?.to === "table") {
      const added = tableOf(saved.payload, proposal.tableKey).at(-1)

      acceptedRow = added ? screenTextIn(added, "id") : proposal.tableKey
    }

    await decide(
      transaction,
      { id: suggestion.id, by: actor, now },
      { state: "accepted", row: acceptedRow }
    )

    await writeAudit(
      transaction,
      {
        recordId: saved.id,
        projectId,
        actor,
        action: "updated",
        reason: "Accepted AI suggestion",
        at: now,
      },
      [
        {
          field: `suggestions.${suggestion.id}`,
          oldValue: "pending",
          newValue: {
            state: "accepted",
            row: acceptedRow,
            mode: suggestion.mode,
            kind: suggestion.kind,
            suggestedBy: "ai",
          },
        },
      ]
    )

    return saved
  })
}
