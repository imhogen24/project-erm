import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError } from "@imhogen/engine/errors"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { RecordNotEditableError } from "@imhogen/engine/records/record-errors"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool, listTools } from "@imhogen/engine/tools/registry"
import { and, eq, ne } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  applyScreenSuggestion,
  screenSuggestionMessages,
  screenTextIn,
  whyNotAcceptScreen,
  type ShownScreenSuggestion,
} from "@/lib/screen-ai/suggestions"
import {
  decide,
  holdPendingScreen,
  pendingScreenSuggestionsForTools,
} from "@/server/ai/suggestions"
import { saveScreen } from "@/server/phases/save-screen"
import { writeRefusal } from "@/server/phases/write-refusal"
import { isStudentRole } from "@/server/projects/project-people"
import { openProject } from "@/server/projects/with-project"

import { assertScreenStudent } from "./access"
import { screenRulesOf } from "./registry"
import { pendingShownSuggestions, shownScreenSuggestion } from "./shown"

export type OneScreenSuggestion = {
  projectId: string
  toolId: string
  suggestionId: string
}

export class StaleScreenAcceptError extends EngineError {
  constructor() {
    super("INVALID_STATE", screenSuggestionMessages.stale)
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

// Accepts a pending screen suggestion, applying ONLY the values stored in `ai_suggestions`
// through `saveScreen` in one transaction with marking the suggestion accepted.
export async function acceptScreenSuggestion({
  ctx: { database, actor },
  input: { projectId, toolId, suggestionId, expectedUpdatedAt },
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneScreenSuggestion & { expectedUpdatedAt: Date | null }
  now?: Date
}): Promise<{ saved: ToolRecord; suggestions: ShownScreenSuggestion[] }> {
  const tool = getTool(toolId)
  const rules = screenRulesOf(toolId)

  if (!tool || !rules) {
    throw new EngineError("NOT_FOUND", "This suggestion is not there.")
  }

  return database.transaction(async (transaction) => {
    const opened = await openProject({
      ctx: { database: transaction, actor },
      input: { projectId },
    })

    assertScreenStudent(opened.roles.some(isStudentRole))

    // Lock project (key share) and phase (share) first, matching saveScreen lock order.
    const refused = await writeRefusal(
      transaction,
      actor,
      { projectId, toolId },
      { hold: true }
    )

    if (refused !== undefined) {
      throw new RecordNotEditableError(refused)
    }

    // Lock the suggestion row so two students accepting at once serialize cleanly.
    const suggestion = await holdPendingScreen(transaction, {
      id: suggestionId,
      projectId,
      toolId,
    })

    if (suggestion.sort === "note") {
      throw new EngineError(
        "INVALID_STATE",
        screenSuggestionMessages.cannotAcceptNote
      )
    }

    const [record] = await transaction
      .select()
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          eq(toolRecords.toolId, toolId),
          eq(toolRecords.cycle, 1),
          ne(toolRecords.state, "void")
        )
      )
      .for("update")

    if (
      (record?.updatedAt.getTime() ?? null) !==
      (expectedUpdatedAt?.getTime() ?? null)
    ) {
      throw new StaleScreenAcceptError()
    }

    const currentPayload = record?.payload ?? {}
    const shown = shownScreenSuggestion(tool, rules, suggestion)
    const stop = whyNotAcceptScreen(shown, currentPayload)

    if (stop) {
      throw new EngineError("INVALID_STATE", stop)
    }

    const applied = applyScreenSuggestion(
      sendablePayload(tool, currentPayload),
      shown
    )

    const saved = await saveScreen({
      ctx: { database: transaction, actor },
      input: {
        projectId,
        toolId,
        values: applied.values,
        expectedUpdatedAt: record?.updatedAt,
      },
    })

    let acceptedRow = applied.acceptedRow

    if (shown.addition?.target === "table") {
      const added = tableOf(saved.payload, shown.tableKey).at(-1)

      acceptedRow = added ? screenTextIn(added, "id") : shown.tableKey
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
          field: `screen.${toolId}.suggestions.${suggestion.id}`,
          oldValue: "pending",
          newValue: {
            state: "accepted",
            row: acceptedRow,
            sort: suggestion.sort,
            kind: suggestion.kind,
            suggestedBy: "ai",
          },
        },
      ]
    )

    const suggestions = await pendingShownSuggestions(transaction, {
      projectId,
      toolId,
    })

    return { saved, suggestions }
  })
}

// Rejects a change/addition or dismisses a note. Nothing in the screen changes.
export async function rejectScreenSuggestion({
  ctx: { database, actor },
  input: { projectId, toolId, suggestionId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneScreenSuggestion
  now?: Date
}): Promise<{ suggestions: ShownScreenSuggestion[] }> {
  return database.transaction(async (transaction) => {
    const opened = await openProject({
      ctx: { database: transaction, actor },
      input: { projectId },
    })

    assertScreenStudent(opened.roles.some(isStudentRole))

    const refused = await writeRefusal(
      transaction,
      actor,
      { projectId, toolId },
      { hold: true }
    )

    if (refused !== undefined) {
      throw new RecordNotEditableError(refused)
    }

    const suggestion = await holdPendingScreen(transaction, {
      id: suggestionId,
      projectId,
      toolId,
    })

    await decide(
      transaction,
      { id: suggestion.id, by: actor, now },
      { state: "rejected" }
    )

    await writeAudit(
      transaction,
      {
        recordId: null,
        projectId,
        actor,
        action: "updated",
        at: now,
      },
      [
        {
          field: `screen.${toolId}.suggestions.${suggestion.id}`,
          oldValue: "pending",
          newValue: suggestion.sort === "note" ? "dismissed" : "rejected",
        },
      ]
    )

    const suggestions = await pendingShownSuggestions(transaction, {
      projectId,
      toolId,
    })

    return { suggestions }
  })
}

// Marks all waiting screen suggestions of a phase as lapsed when the phase is submitted,
// inside the submission transaction.
export async function lapsePhaseSuggestions(
  transaction: Transaction,
  {
    projectId,
    workbook,
    actor,
    now,
  }: { projectId: string; workbook: string; actor: string; now: Date }
): Promise<void> {
  const toolIds = listTools()
    .filter((tool) => tool.workbook === workbook)
    .map((tool) => tool.id)

  const waiting = await pendingScreenSuggestionsForTools(transaction, {
    projectId,
    toolIds,
  })

  for (const suggestion of waiting) {
    await decide(
      transaction,
      { id: suggestion.id, by: actor, now },
      { state: "lapsed" }
    )

    await writeAudit(
      transaction,
      {
        recordId: null,
        projectId,
        actor,
        action: "updated",
        at: now,
      },
      [
        {
          field: `screen.${suggestion.toolId}.suggestions.${suggestion.id}`,
          oldValue: "pending",
          newValue: "lapsed",
        },
      ]
    )
  }
}
