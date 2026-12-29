import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError, isEngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, eq, inArray, ne } from "drizzle-orm"

import { aiSuggestions, toolRecords } from "@/db/schema"
import {
  screenSuggestionMessages,
  type ShownScreenSuggestion,
} from "@/lib/screen-ai/suggestions"
import { AiError } from "@/server/ai/ai-error"
import { currentAi, type AiProvider } from "@/server/ai/provider"
import {
  aiMessages,
  endRequest,
  SCREEN_MOST_IN_A_DAY,
  startRequest,
} from "@/server/ai/requests"
import { screenSuggestionsFor } from "@/server/ai/suggestions"
import { phaseOfTool } from "@/server/phases/read-phases"
import { isStudentRole } from "@/server/projects/project-people"
import { projectNotActive } from "@/server/projects/project-errors"
import { changeProject, openProject } from "@/server/projects/with-project"
import { assertPlanIncludes } from "@/server/workspaces/plan-includes"

import { assertScreenStudent } from "./access"
import { checkedScreenSuggestions } from "./checks"
import { screenMaterialOf } from "./material"
import { screenRulesOf } from "./registry"
import type { ScreenRules, SentMaterial } from "./rules"
import { buildScreenInstructions, screenSuggestionSchema } from "./schema"
import { pendingShownSuggestions } from "./shown"

export type CheckScreenInput = {
  projectId: string
  toolId: string
  // The updatedAt of the record on screen, or null when no record existed yet.
  expectedUpdatedAt: Date | null
}

export class StaleScreenCheckError extends EngineError {
  constructor() {
    super("INVALID_STATE", screenSuggestionMessages.stale)
  }
}

const couldNotBeMade = () => new EngineError("INVALID_STATE", aiMessages.failed)

async function readRecordPayload(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<{ payload: JsonObject; updatedAt: Date } | undefined> {
  const [record] = await database
    .select({ payload: toolRecords.payload, updatedAt: toolRecords.updatedAt })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        eq(toolRecords.cycle, 1),
        ne(toolRecords.state, "void")
      )
    )

  return record
}

async function readOtherScreens(
  database: Reader,
  projectId: string,
  rules: ScreenRules
): Promise<
  Record<
    string,
    { tool: NonNullable<ReturnType<typeof getTool>>; values: JsonObject }
  >
> {
  const ids = rules.alsoRead.map(({ toolId }) => toolId)

  if (ids.length === 0) {
    return {}
  }

  const records = await database
    .select({ toolId: toolRecords.toolId, payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.toolId, ids),
        eq(toolRecords.cycle, 1),
        ne(toolRecords.state, "void")
      )
    )

  const result: Record<
    string,
    { tool: NonNullable<ReturnType<typeof getTool>>; values: JsonObject }
  > = {}

  for (const record of records) {
    const tool = getTool(record.toolId)

    if (tool) {
      result[record.toolId] = { tool, values: record.payload }
    }
  }

  return result
}

type Started = {
  requestId: string
  material: SentMaterial
  read: JsonObject
}

const start = (
  ctx: ActionContext,
  { projectId, toolId, expectedUpdatedAt }: CheckScreenInput,
  rules: ScreenRules,
  model: string,
  now: Date
): Promise<Started> =>
  changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project, details, roles } = inside

    assertScreenStudent(roles.some(isStudentRole))

    if (project.status !== "active") {
      throw projectNotActive(project)
    }

    const phase = await phaseOfTool(transaction, projectId, toolId, {
      hold: true,
    })

    if (phase?.state !== "open") {
      throw new EngineError("INVALID_STATE", screenSuggestionMessages.phaseShut)
    }

    await assertPlanIncludes(transaction, details.workspaceId, "aiHelpers")

    const record = await readRecordPayload(transaction, projectId, toolId)

    if (
      (record?.updatedAt.getTime() ?? null) !==
      (expectedUpdatedAt?.getTime() ?? null)
    ) {
      throw new StaleScreenCheckError()
    }

    const tool = getTool(toolId)!
    const read = record?.payload ?? {}
    const otherScreens = await readOtherScreens(transaction, projectId, rules)

    const material = screenMaterialOf({
      tool,
      values: read,
      otherScreens,
      rules,
    })

    if (!material) {
      throw new EngineError(
        "INVALID_INPUT",
        screenSuggestionMessages.nothingWritten
      )
    }

    const requestId = await startRequest(transaction, {
      projectId,
      purpose: "screen",
      toolId,
      askedBy: actor,
      model,
      now,
      mostInADay: SCREEN_MOST_IN_A_DAY,
    })

    return { requestId, material, read }
  })

const store = (
  ctx: ActionContext,
  { projectId, toolId }: Pick<CheckScreenInput, "projectId" | "toolId">,
  rules: ScreenRules,
  { requestId, material, read }: Started,
  { answer, tokens }: Awaited<ReturnType<typeof askFor>>,
  model: string
): Promise<{ count: number; suggestions: ShownScreenSuggestion[] }> =>
  changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project, roles } = inside

    assertScreenStudent(roles.some(isStudentRole))

    if (project.status !== "active") {
      throw projectNotActive(project)
    }

    const phase = await phaseOfTool(transaction, projectId, toolId, {
      hold: true,
    })

    if (phase?.state !== "open") {
      throw new EngineError("INVALID_STATE", screenSuggestionMessages.phaseShut)
    }

    if (!(await endRequest(transaction, requestId, { tokens }))) {
      throw new AiError("timeout", tokens)
    }

    const nowRecord = await readRecordPayload(transaction, projectId, toolId)
    const now = nowRecord?.payload ?? {}
    const otherScreens = await readOtherScreens(transaction, projectId, rules)

    const otherNow = Object.fromEntries(
      Object.entries(otherScreens).map(([id, { values }]) => [id, values])
    )

    const earlier = (
      await screenSuggestionsFor(transaction, { projectId, toolId })
    ).map((row) => ({
      sort: row.sort!,
      kind: row.kind!,
      tableKey: row.tableKey,
      rowId: row.rowId,
      columnKey: row.columnKey,
      cells: row.cells,
      held: row.held,
      optionTexts: row.optionTexts ?? null,
      state: row.state,
    }))

    const checked = checkedScreenSuggestions(answer, rules, {
      material,
      read,
      now,
      otherNow,
      earlier,
    })

    if (checked.length > 0) {
      const stored = await transaction
        .insert(aiSuggestions)
        .values(
          checked.map((each, place) => ({
            requestId,
            projectId,
            toolId,
            place,
            sort: each.sort,
            kind: each.kind,
            tableKey: each.tableKey,
            rowId: each.rowId,
            columnKey: each.columnKey,
            cells: each.cells,
            held: each.held,
            why: each.why,
            quote: each.quote,
            optionTexts: each.optionTexts,
          }))
        )
        .returning()

      await writeAudit(
        transaction,
        { recordId: null, projectId, actor, action: "created" },
        [
          {
            field: `screen.${toolId}.suggestions`,
            oldValue: null,
            newValue: {
              request: requestId,
              model,
              suggestions: stored.map(
                ({ id, sort, kind, tableKey, rowId, columnKey }) => ({
                  id,
                  sort,
                  kind,
                  table: tableKey,
                  row: rowId,
                  column: columnKey,
                })
              ),
            },
          },
        ]
      )
    }

    const suggestions = await pendingShownSuggestions(transaction, {
      projectId,
      toolId,
    })

    return { count: checked.length, suggestions }
  })

const askFor = (
  provider: AiProvider,
  rules: ScreenRules,
  material: SentMaterial
) =>
  provider.ask({
    instructions: buildScreenInstructions(rules),
    text: material.text,
    schema: screenSuggestionSchema,
    ...(rules.practice && { practice: () => rules.practice!(material) }),
  })

// Asks the AI to check a workbook screen and stores verified suggestions as pending.
// Nothing in `tool_records` changes here. No transaction is held while the AI reads.
export async function checkScreenWithAi({
  ctx,
  input,
  provider = currentAi(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: CheckScreenInput
  provider?: AiProvider
  now?: Date
}): Promise<{ count: number; suggestions: ShownScreenSuggestion[] }> {
  const opened = await openProject({
    ctx,
    input: { projectId: input.projectId },
  })

  assertScreenStudent(opened.roles.some(isStudentRole))

  const rules = screenRulesOf(input.toolId)

  if (!rules) {
    throw new EngineError("NOT_FOUND", "This screen has no AI helper.")
  }

  if (!provider) {
    throw new EngineError("INVALID_STATE", aiMessages.off)
  }

  const started = await start(ctx, input, rules, provider.model, now)

  try {
    const answered = await askFor(provider, rules, started.material)

    return await store(
      ctx,
      { projectId: input.projectId, toolId: input.toolId },
      rules,
      started,
      answered,
      provider.model
    )
  } catch (error) {
    const failed = error instanceof AiError ? error : undefined
    const refused = isEngineError(error) ? error : undefined
    const failureCode = failed?.code ?? refused?.code.toLowerCase() ?? "fault"

    await endRequest(ctx.database, started.requestId, {
      failureCode,
      tokens: failed?.tokens,
    })
    // Never log the error text itself: it may quote student answers.
    console.error(
      `A screen AI request gave no suggestions: ${failureCode} (${started.requestId})`
    )

    throw refused ?? couldNotBeMade()
  }
}
