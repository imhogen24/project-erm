import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { Database } from "@imhogen/engine/db"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError, isEngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"
import type { z } from "zod"

import type { SuggestedCells, SuggestionSource } from "@/db/ai-lists"
import { aiSuggestions, type AiSuggestion } from "@/db/schema"
import { suggestionMessages } from "@/lib/minutes/suggestions"
import { AiError } from "@/server/ai/ai-error"
import type { Material } from "@/server/ai/approved-work/material"
import { draftMessages, startDraft } from "@/server/ai/chapter-requests"
import { currentAi, type AiProvider } from "@/server/ai/provider"
import { endRequest } from "@/server/ai/requests"
import { suggestionsOnRecord } from "@/server/ai/suggestions"
import { saveScreen } from "@/server/phases/save-screen"
import { writeRefusal } from "@/server/phases/write-refusal"
import { isStudentRole } from "@/server/projects/project-people"
import {
  changeProject,
  openProject,
  type InProject,
  type OpenedProject,
} from "@/server/projects/with-project"
import { assertPlanIncludes } from "@/server/workspaces/plan-includes"

import { chapterRecord, holdChapterRecord } from "./chapter-record"

export type DraftInput = { projectId: string; toolId: string }

// For the call with its second try. The route has 300 seconds.
const TIME_LIMIT_MS = 240_000

// Eight long sections and the thinking before them.
const MOST_TOKENS = 20_000

export const notAvailable = () =>
  new EngineError("INVALID_STATE", draftMessages.off)

const notMade = () => new EngineError("INVALID_STATE", draftMessages.failed)

// One thing the AI drafted for a table of a screen, as it waits to be decided.
export type Drafted = {
  tableKey: string
  rowId: string | null
  cells: SuggestedCells
  held: SuggestedCells
  quote: string
  sources: SuggestionSource[]
}

// Refuses a screen that has no draft in this project.
type AssertHas = (database: Reader, opened: OpenedProject) => Promise<void>

// What is drafted from approved work: a chapter, or the slides.
export type DraftKind<Answer, Sent extends Material> = {
  assertHas: AssertHas
  read: (database: Database, project: OpenedProject["project"]) => Promise<Sent>
  instructions: string
  schema: z.ZodType<Answer>
  // What the practice helper answers, where its own answer does not fit.
  practice?: (material: Sent) => Answer
  // Said while this screen is being drafted.
  running: string
  // Why nothing more can be drafted for the screen as it is now, so the AI is not asked.
  // Left out, there is always room.
  whyFull?: (
    payload: JsonObject | undefined,
    earlier: readonly Pick<AiSuggestion, "state">[]
  ) => string | undefined
  // What is kept of the answer, on the screen as it is now.
  checked: (
    answer: Answer,
    against: {
      material: Sent
      payload: JsonObject | undefined
      earlier: readonly Pick<AiSuggestion, "state" | "cells">[]
    }
  ) => Drafted[]
}

// Whoever asks is a student, the screen has a draft, its phase is open and the plan
// includes it. With `hold` it stays so until the end of the transaction.
async function assertMayDraft(
  database: Reader,
  actor: string,
  opened: OpenedProject,
  toolId: string,
  { hold, assertHas }: { hold: boolean; assertHas: AssertHas }
): Promise<void> {
  const { project, details, roles } = opened

  if (!roles.some(isStudentRole)) {
    throw new EngineError("FORBIDDEN", suggestionMessages.onlyStudents)
  }

  await assertHas(database, opened)

  const at = { projectId: project.id, toolId }
  const refused = await writeRefusal(database, actor, at, { hold })

  if (refused !== undefined) {
    throw new EngineError("INVALID_STATE", refused)
  }

  await assertPlanIncludes(database, details.workspaceId, "aiHelpers")
}

async function assertHasRoom(
  database: Reader,
  record: Awaited<ReturnType<typeof chapterRecord>>,
  whyFull: DraftKind<never, Material>["whyFull"]
): Promise<void> {
  const why =
    record &&
    whyFull?.(record.payload, await suggestionsOnRecord(database, record.id))

  if (why !== undefined) {
    throw new EngineError("INVALID_STATE", why)
  }
}

// The screen's record, or an empty one where nobody has written yet. A student who
// starts it at this moment is first, and theirs is taken.
async function recordFor(
  transaction: Transaction,
  actor: string,
  at: DraftInput
) {
  try {
    await saveScreen({
      ctx: { database: transaction, actor },
      input: { ...at, values: {} },
    })
  } catch (error) {
    if (!(await holdChapterRecord(transaction, at.projectId, at.toolId))) {
      throw error
    }
  }

  return (await holdChapterRecord(transaction, at.projectId, at.toolId))!
}

async function store(
  { transaction, actor }: InProject,
  at: DraftInput,
  {
    requestId,
    model,
    keptOf,
  }: {
    requestId: string
    model: string
    keptOf: (
      payload: JsonObject | undefined,
      earlier: readonly AiSuggestion[]
    ) => Drafted[]
  }
): Promise<number> {
  const checkedFor = async (
    record: Awaited<ReturnType<typeof holdChapterRecord>>
  ) =>
    keptOf(
      record?.payload,
      record ? await suggestionsOnRecord(transaction, record.id) : []
    )

  const found = await holdChapterRecord(transaction, at.projectId, at.toolId)

  if (!found && (await checkedFor(undefined)).length === 0) {
    return 0
  }

  const record = found ?? (await recordFor(transaction, actor, at))
  const checked = await checkedFor(record)

  if (checked.length === 0) {
    return 0
  }

  const stored = await transaction
    .insert(aiSuggestions)
    .values(
      checked.map((each, place) => ({
        ...each,
        place,
        requestId,
        recordId: record.id,
      }))
    )
    .returning()

  await writeAudit(
    transaction,
    {
      recordId: record.id,
      projectId: at.projectId,
      actor,
      action: "created",
    },
    [
      {
        field: "suggestions",
        oldValue: null,
        newValue: {
          request: requestId,
          model,
          suggestions: stored.map(
            ({ id, tableKey, rowId, cells, sources }) => ({
              id,
              table: tableKey,
              row: rowId,
              cells,
              sources: (sources ?? []).map(({ name }) => name),
            })
          ),
        },
      },
    ]
  )

  return stored.length
}

// Asks the AI to draft something from approved work. Nothing on the screen changes: what
// it drafts waits until a student decides it. No transaction is open while the AI writes.
export async function draftFromWork<Answer, Sent extends Material>(
  kind: DraftKind<Answer, Sent>,
  {
    ctx,
    input: at,
    provider = currentAi(),
    now = new Date(),
  }: {
    ctx: ActionContext
    input: DraftInput
    provider?: AiProvider
    now?: Date
  }
): Promise<{ count: number }> {
  const { database, actor } = ctx
  const { projectId, toolId } = at
  const { assertHas, practice, whyFull } = kind
  const opened = await openProject({ ctx, input: { projectId } })

  // Before the approved work is read, which takes longer than all the rest.
  await assertMayDraft(database, actor, opened, toolId, {
    hold: false,
    assertHas,
  })

  if (!provider) {
    throw notAvailable()
  }

  await assertHasRoom(
    database,
    await chapterRecord(database, projectId, toolId),
    whyFull
  )

  const { model } = provider
  const material = await kind.read(database, opened.project)

  if (!material.hasRows) {
    throw new EngineError("INVALID_STATE", draftMessages.noWork)
  }

  const requestId = await changeProject({ ctx, projectId }, async (inside) => {
    await assertMayDraft(inside.transaction, actor, inside, toolId, {
      hold: true,
      assertHas,
    })
    await assertHasRoom(
      inside.transaction,
      await holdChapterRecord(inside.transaction, projectId, toolId),
      whyFull
    )

    return startDraft(
      inside.transaction,
      {
        projectId,
        toolId,
        notRead: material.notRead,
        askedBy: actor,
        model,
        now,
      },
      kind.running
    )
  })

  try {
    const { answer, tokens } = await provider.ask({
      instructions: kind.instructions,
      text: material.text,
      schema: kind.schema,
      ...(practice && { practice: () => practice(material) }),
      timeLimit: TIME_LIMIT_MS,
      mostTokens: MOST_TOKENS,
    })

    const count = await changeProject({ ctx, projectId }, async (inside) => {
      await assertMayDraft(inside.transaction, actor, inside, toolId, {
        hold: true,
        assertHas,
      })

      // One that took too long was given up, and another may run by now.
      if (!(await endRequest(inside.transaction, requestId, { tokens }))) {
        throw new AiError("timeout", tokens)
      }

      return store(inside, at, {
        requestId,
        model,
        keptOf: (payload, earlier) =>
          kind.checked(answer, { material, payload, earlier }),
      })
    })

    return { count }
  } catch (error) {
    const failed = error instanceof AiError ? error : undefined
    // Closed or taken from the team while the AI wrote: the person hears that.
    const refused = isEngineError(error) ? error : undefined
    const failureCode = failed?.code ?? refused?.code.toLowerCase() ?? "fault"

    await endRequest(database, requestId, {
      failureCode,
      tokens: failed?.tokens,
    })
    // Never the error itself: it may quote approved work.
    console.error(`An AI draft was not made: ${failureCode} (${requestId})`)

    throw refused ?? notMade()
  }
}
