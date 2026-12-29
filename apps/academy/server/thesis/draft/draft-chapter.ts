import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError, isEngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"

import { aiSuggestions } from "@/db/schema"
import { sectionsOf } from "@/lib/chapter-problems"
import { suggestionMessages } from "@/lib/minutes/suggestions"
import { routes } from "@/lib/project-routes"
import { chaptersOf, draftedChapter, type OfThesis } from "@/lib/thesis"
import { AiError } from "@/server/ai/ai-error"
import { draftMessages, startDraft } from "@/server/ai/chapter-requests"
import { currentAi, type AiProvider } from "@/server/ai/provider"
import { endRequest } from "@/server/ai/requests"
import { suggestionsOnRecord } from "@/server/ai/suggestions"
import { saveScreen } from "@/server/phases/save-screen"
import { writeRefusal } from "@/server/phases/write-refusal"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import {
  changeProject,
  openProject,
  type InProject,
  type OpenedProject,
} from "@/server/projects/with-project"
import { isLeftOutChapter } from "@/server/thesis/left-out"
import { assertPlanIncludes } from "@/server/workspaces/plan-includes"

import { checkedSections } from "./chapter-checks"
import { chapterMaterial, type ChapterMaterial } from "./chapter-material"
import { holdChapterRecord } from "./chapter-record"
import {
  CHAPTER_INSTRUCTIONS,
  chapterSchema,
  type AiChapter,
} from "./chapter-schema"

export type DraftInput = { projectId: string; toolId: string }

// For the call with its second try. The route has 300 seconds.
const TIME_LIMIT_MS = 240_000

// Eight long sections and the thinking before them.
const MOST_TOKENS = 20_000

const notAvailable = () => new EngineError("INVALID_STATE", draftMessages.off)

const notMade = () => new EngineError("INVALID_STATE", draftMessages.failed)

// Whoever asks is a student, the chapter is one that has a draft and is not left out, the
// last phase is open and the plan includes it. With `hold` it stays so until the end of
// the transaction.
async function assertMayDraft(
  database: Reader,
  actor: string,
  { project, details, roles }: OpenedProject,
  toolId: string,
  { hold }: { hold: boolean }
): Promise<OfThesis> {
  if (!roles.some(isStudentRole)) {
    throw new EngineError("FORBIDDEN", suggestionMessages.onlyStudents)
  }

  const chapter = draftedChapter(toolId)
  const last = routes[project.serviceTrack].phases.at(-1)!.workbook

  if (!chapter || !chaptersOf(last).some((each) => each.toolId === toolId)) {
    throw notAvailable()
  }

  const at = { projectId: project.id, toolId }

  if (await isLeftOutChapter(database, at)) {
    throw projectNotFound()
  }

  const refused = await writeRefusal(database, actor, at, { hold })

  if (refused !== undefined) {
    throw new EngineError("INVALID_STATE", refused)
  }

  await assertPlanIncludes(database, details.workspaceId, "aiHelpers")

  return chapter
}

// The chapter's record, or an empty one where nobody has written yet. A student who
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

type Answered = {
  requestId: string
  model: string
  material: ChapterMaterial
  answer: AiChapter
}

async function store(
  { transaction, actor }: InProject,
  at: DraftInput,
  { requestId, model, material, answer }: Answered
): Promise<number> {
  const checkedFor = async (
    record: Awaited<ReturnType<typeof holdChapterRecord>>
  ) =>
    checkedSections(answer, {
      rowByKey: material.rowByKey,
      offered: material.offered,
      sections: sectionsOf(record?.payload),
      earlier: record ? await suggestionsOnRecord(transaction, record.id) : [],
    })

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

// Asks the AI to draft the sections of a chapter from approved work. Nothing in the
// chapter changes: each section waits until a student decides it. No transaction is open
// while the AI writes.
export async function draftChapter({
  ctx,
  input: at,
  provider = currentAi(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: DraftInput
  provider?: AiProvider
  now?: Date
}): Promise<{ count: number }> {
  const { database, actor } = ctx
  const { projectId, toolId } = at
  const opened = await openProject({ ctx, input: { projectId } })

  // Before the approved work is read, which takes longer than all the rest.
  const chapter = await assertMayDraft(database, actor, opened, toolId, {
    hold: false,
  })

  if (!provider) {
    throw notAvailable()
  }

  const { model } = provider
  const material = await chapterMaterial(database, opened.project, chapter)

  if (!material.hasRows) {
    throw new EngineError("INVALID_STATE", draftMessages.noWork)
  }

  const requestId = await changeProject({ ctx, projectId }, async (inside) => {
    await assertMayDraft(inside.transaction, actor, inside, toolId, {
      hold: true,
    })

    return startDraft(inside.transaction, {
      projectId,
      toolId,
      notRead: material.notRead,
      askedBy: actor,
      model,
      now,
    })
  })

  try {
    const { answer, tokens } = await provider.ask({
      instructions: CHAPTER_INSTRUCTIONS,
      text: material.text,
      schema: chapterSchema,
      timeLimit: TIME_LIMIT_MS,
      mostTokens: MOST_TOKENS,
    })

    const count = await changeProject({ ctx, projectId }, async (inside) => {
      await assertMayDraft(inside.transaction, actor, inside, toolId, {
        hold: true,
      })

      // One that took too long was given up, and another may run by now.
      if (!(await endRequest(inside.transaction, requestId, { tokens }))) {
        throw new AiError("timeout", tokens)
      }

      return store(inside, at, { requestId, model, material, answer })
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
