import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError, isEngineError } from "@imhogen/engine/errors"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { and, eq, inArray } from "drizzle-orm"

import type { SuggestedCells } from "@/db/ai-lists"
import { aiRequests, aiSuggestions, toolRecords } from "@/db/schema"
import {
  activeWarningsForCheck,
  checkedScreenAnswer,
  type RawScreenAiAnswer,
} from "./checks"
import { buildScreenMaterial, type BuiltScreenMaterial } from "./material"
import { screenAiMessages, type ScreenAiRules } from "@/lib/screen-ai/types"
import {
  sameCells,
  warningIdentity,
  watchedCellsOf,
} from "@/lib/screen-ai/warnings"
import { AiError } from "@/server/ai/ai-error"
import { currentAi, type AiProvider } from "@/server/ai/provider"
import { aiMessages, endRequest } from "@/server/ai/requests"
import { startScreenRequest } from "@/server/ai/screen-requests"
import { decide } from "@/server/ai/suggestions"
import { isStudentRole } from "@/server/projects/project-people"
import { changeProject, type InProject } from "@/server/projects/with-project"
import {
  holdChapterRecord,
  recordFor,
} from "@/server/thesis/draft/chapter-record"
import { assertPlanIncludes } from "@/server/workspaces/plan-includes"
import { screenAiRulesFor } from "@/lib/ai-rules"

import { readOpenScreen } from "./open-screen"
import { screenEntriesOf } from "./read-screen-ai"
import { buildScreenInstructions, screenAiAnswerSchema } from "./schema"

export type CheckScreenInput = {
  projectId: string
  toolId: string
}

const couldNotCheck = () =>
  new EngineError("INVALID_STATE", screenAiMessages.failed)

function assertStudentOnProject(inside: Pick<InProject, "roles">) {
  if (!inside.roles.some(isStudentRole)) {
    throw new EngineError("FORBIDDEN", screenAiMessages.onlyStudents)
  }
}

type StartedCheck = {
  // What each warning was about when the AI was asked, by its identity.
  asked: Map<string, { sentence: string; held: SuggestedCells }>
  requestId: string
  material: BuiltScreenMaterial
  needsAiCall: boolean
  tool: ToolDefinition
}

const startCheck = (
  ctx: ActionContext,
  { projectId, toolId }: CheckScreenInput,
  rules: ScreenAiRules,
  model: string,
  now: Date,
  toolOverride?: ToolDefinition
): Promise<StartedCheck> =>
  changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, details } = inside

    assertStudentOnProject(inside)
    await assertPlanIncludes(transaction, details.workspaceId, "aiHelpers")

    const shown = await readOpenScreen(inside, toolId, toolOverride)

    const earlier = await screenEntriesOf(transaction, {
      projectId,
      toolId,
    })

    const allCurrentWarnings = rules.warnings({
      values: shown.values,
      around: shown.around,
    })

    const activeWarnings = activeWarningsForCheck(allCurrentWarnings, earlier)

    const material = buildScreenMaterial({
      rules,
      tool: shown.tool,
      values: shown.values,
      around: shown.around,
      warnings: activeWarnings,
    })

    const requestId = await startScreenRequest(transaction, {
      projectId,
      toolId,
      askedBy: actor,
      model,
      now,
    })

    return {
      requestId,
      material,
      tool: shown.tool,
      needsAiCall: material.warningsForAi.length > 0 || Boolean(rules.askNotes),
      asked: new Map(
        activeWarnings.map((warning) => [
          warningIdentity(warning),
          {
            sentence: warning.sentence,
            held: watchedCellsOf(warning, shown.values, shown.tool),
          },
        ])
      ),
    }
  })

const storeCheck = (
  ctx: ActionContext,
  { projectId, toolId }: CheckScreenInput,
  rules: ScreenAiRules,
  started: StartedCheck,
  {
    answer,
    tokens,
  }: {
    answer: RawScreenAiAnswer
    tokens?: { tokensIn: number; tokensOut: number }
  },
  model: string,
  now: Date,
  toolOverride?: ToolDefinition
): Promise<number> =>
  changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project } = inside

    assertStudentOnProject(inside)

    const shown = await readOpenScreen(inside, toolId, toolOverride)

    if (!(await endRequest(transaction, started.requestId, { tokens }))) {
      throw new AiError("timeout", tokens)
    }

    const earlier = await screenEntriesOf(transaction, {
      projectId,
      toolId,
    })

    const allCurrentWarnings = rules.warnings({
      values: shown.values,
      around: shown.around,
    })

    const activeWarnings = activeWarningsForCheck(allCurrentWarnings, earlier)

    const checked = checkedScreenAnswer(answer, {
      rules,
      material: started.material,
      allCurrentWarnings,
      activeWarnings,
      values: shown.values,
      around: shown.around,
      tool: shown.tool,
      earlier,
    })

    // Lapse earlier pending warnings on this screen so there is never a duplicate
    // pending warning and any row that now passes no longer stays pending.
    const earlierPendingWarnings = earlier.filter(
      (each) => each.state === "pending" && each.entryKind === "warning"
    )

    for (const old of earlierPendingWarnings) {
      await decide(
        transaction,
        { id: old.id, by: actor, now },
        { state: "lapsed" }
      )
    }

    // Somebody may have typed while the AI read. Its advice is about what it was sent.
    const warnings = checked.warnings.map((warning) => {
      const asked = started.asked.get(
        warningIdentity({ ...warning, key: warning.warningKey })
      )

      const isSame =
        asked?.sentence === warning.sentence &&
        sameCells(asked.held, warning.held)

      return isSame ? warning : { ...warning, advice: null }
    })

    const toInsert = [...warnings, ...checked.notes]

    if (toInsert.length === 0) {
      return 0
    }

    const record =
      (await holdChapterRecord(transaction, projectId, toolId)) ??
      (await recordFor(transaction, actor, { projectId, toolId }))

    const stored = await transaction
      .insert(aiSuggestions)
      .values(
        toInsert.map((entry, place) => ({
          requestId: started.requestId,
          recordId: record.id,
          entryKind: entry.entryKind,
          kind: entry.kind,
          warningKey: entry.entryKind === "warning" ? entry.warningKey : null,
          placeData: entry.place,
          sentence: entry.sentence,
          advice: entry.entryKind === "warning" ? entry.advice : null,
          place,
          tableKey: entry.tableKey,
          rowId: entry.rowId,
          cells: entry.cells,
          held: entry.held,
          quote: entry.quote,
        }))
      )
      .returning()

    await writeAudit(
      transaction,
      {
        recordId: null,
        projectId: project.id,
        actor,
        action: "created",
        at: now,
      },
      [
        {
          field: `screen.${toolId}.ai`,
          oldValue: null,
          newValue: {
            request: started.requestId,
            model,
            entries: stored.map(
              ({ id, entryKind, kind, warningKey, sentence, advice }) => ({
                id,
                entryKind,
                kind,
                key: warningKey,
                sentence,
                advice,
              })
            ),
          },
        },
      ]
    )

    return stored.length
  })

const emptyAnswer: RawScreenAiAnswer = {
  advice: [],
  notes: [],
  suggestions: [],
}

// Runs AI-04 / screen AI check for a screen of an open phase. No transaction is held
// while the AI runs; a failed check stores nothing.
export async function checkScreen({
  ctx,
  input,
  provider = currentAi(),
  now = new Date(),
  rulesOverride,
  toolOverride,
}: {
  ctx: ActionContext
  input: CheckScreenInput
  provider?: AiProvider
  now?: Date
  rulesOverride?: ScreenAiRules
  toolOverride?: ToolDefinition
}): Promise<{ count: number }> {
  const rules = rulesOverride ?? screenAiRulesFor(input.toolId)

  if (!rules) {
    throw new EngineError("INVALID_STATE", screenAiMessages.noRules)
  }

  if (!provider) {
    throw new EngineError("INVALID_STATE", aiMessages.off)
  }

  const { model } = provider

  const started = await startCheck(ctx, input, rules, model, now, toolOverride)

  try {
    const answered = started.needsAiCall
      ? await provider.ask({
          instructions: buildScreenInstructions(rules, started.tool),
          text: started.material.text,
          schema: screenAiAnswerSchema,
        })
      : { answer: emptyAnswer, tokens: { tokensIn: 0, tokensOut: 0 } }

    const count = await storeCheck(
      ctx,
      input,
      rules,
      started,
      answered,
      model,
      now,
      toolOverride
    )

    return { count }
  } catch (error) {
    const failed = error instanceof AiError ? error : undefined
    const refused = isEngineError(error) ? error : undefined
    const failureCode = failed?.code ?? refused?.code.toLowerCase() ?? "fault"

    await endRequest(ctx.database, started.requestId, {
      failureCode,
      tokens: failed?.tokens,
    })

    // Never log the error message itself: it may quote the sheet.
    console.error(
      `A screen AI check gave no result: ${failureCode} (${started.requestId})`
    )

    throw refused ?? couldNotCheck()
  }
}

// Lapses all waiting screen AI warnings and notes for the tools of a phase.
// Called inside submitPhase and putVersionBack in the same transaction.
export async function lapseScreenAiForTools(
  {
    transaction,
    actor,
    projectId,
  }: { transaction: Transaction; actor: string; projectId: string },
  { toolIds, now }: { toolIds: readonly string[]; now: Date }
): Promise<void> {
  if (toolIds.length === 0) {
    return
  }

  const pending = await transaction
    .select({ id: aiSuggestions.id, toolId: toolRecords.toolId })
    .from(aiSuggestions)
    .innerJoin(aiRequests, eq(aiRequests.id, aiSuggestions.requestId))
    .innerJoin(toolRecords, eq(toolRecords.id, aiSuggestions.recordId))
    .where(
      and(
        // Drafts of a chapter are not asked for here.
        eq(aiRequests.purpose, "screen"),
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.toolId, [...toolIds]),
        eq(aiSuggestions.state, "pending")
      )
    )

  for (const entry of pending) {
    await decide(
      transaction,
      { id: entry.id, by: actor, now },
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
          field: `screen.${entry.toolId}.ai.${entry.id}`,
          oldValue: "pending",
          newValue: "lapsed",
        },
      ]
    )
  }
}
