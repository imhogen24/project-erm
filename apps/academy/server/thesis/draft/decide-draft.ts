import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError } from "@imhogen/engine/errors"
import { joinPicks, picksOf } from "@imhogen/engine/fields/multi-pick"

import type { AiSuggestion } from "@/db/schema"
import { sectionsOf } from "@/lib/chapter-problems"
import { tableOf } from "@/lib/gate"
import { textIn } from "@/lib/minutes/rows"
import { MOST_PARTS, PARTS_COLUMN } from "@/lib/offered-work"
import {
  sameHeading,
  sourcedSuggestionMessages,
  whyNotAcceptSection,
} from "@/lib/sourced-suggestions"
import { isChapter, isMarked } from "@/lib/thesis"
import { isSlides } from "@/lib/tool-id"
import {
  currentRowsByName,
  sourcesStillMatch,
} from "@/server/ai/approved-work/sources-match"
import { decide, holdPending, type Decision } from "@/server/ai/suggestions"
import { saveScreen } from "@/server/phases/save-screen"
import { writeRefusal } from "@/server/phases/write-refusal"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import { changeProject, type InProject } from "@/server/projects/with-project"
import { approvedWorkOf } from "@/server/thesis/approved-work"
import { isLeftOutChapter } from "@/server/thesis/left-out"
import { limitationsOf } from "@/server/thesis/limitations"
import { offeredFrom } from "@/server/thesis/offered-work"

import { holdChapterRecord } from "./chapter-record"

export type OneChapterSuggestion = {
  projectId: string
  toolId: string
  suggestionId: string
}

const isEmptyRow = (row: JsonObject): boolean => {
  const [section] = sectionsOf({ sections: [row] })

  return (
    section !== undefined &&
    section.heading === "" &&
    section.text === "" &&
    section.picks.length === 0 &&
    section.picture === undefined &&
    section.caption === ""
  )
}

// Applies an accepted drafted section to the chapter's saved answers. Pure.
export function withAcceptedSection(
  payload: JsonObject,
  suggestion: Pick<AiSuggestion, "rowId" | "cells">,
  offeredParts: ReadonlySet<string>
): JsonObject {
  const existing = tableOf(payload, "sections")

  const suggestedPicks = picksOf(suggestion.cells[PARTS_COLUMN] ?? "").filter(
    (code) => offeredParts.has(code)
  )

  const heading = suggestion.cells.heading ?? ""
  const text = suggestion.cells.text ?? ""

  if (suggestion.rowId === null) {
    const added: JsonObject = {
      heading,
      text,
      ...(suggestedPicks.length > 0 && {
        [PARTS_COLUMN]: joinPicks(suggestedPicks.slice(0, MOST_PARTS)),
      }),
    }

    const rest =
      existing.length > 0 && isEmptyRow(existing[0]!)
        ? existing.slice(1)
        : existing

    const nextRows = [...rest, added]

    return { ...payload, sections: nextRows }
  }

  const wanted = sameHeading(suggestion.rowId)

  const index = existing.findIndex(
    (row) => sameHeading(textIn(row, "heading")) === wanted
  )

  const target = existing[index]!

  const hadPicks = picksOf(textIn(target, PARTS_COLUMN))

  const merged = [...new Set([...hadPicks, ...suggestedPicks])].slice(
    0,
    MOST_PARTS
  )

  const updated: JsonObject = {
    ...target,
    text,
    ...(merged.length > 0 && { [PARTS_COLUMN]: joinPicks(merged) }),
  }

  const nextRows = existing.map((row, at) => (at === index ? updated : row))

  return { ...payload, sections: nextRows }
}

export async function mark(
  {
    transaction,
    actor,
    project,
  }: Pick<InProject, "transaction" | "actor" | "project">,
  { id, recordId }: { id: string; recordId: string },
  decision: Decision,
  now: Date
) {
  await decide(transaction, { id, by: actor, now }, decision)
  await writeAudit(
    transaction,
    { recordId, projectId: project.id, actor, action: "updated", at: now },
    [
      {
        field: `suggestions.${id}`,
        oldValue: "pending",
        newValue:
          decision.state === "accepted"
            ? { state: decision.state, row: decision.row }
            : decision.state,
      },
    ]
  )
}

type HeldDraft = InProject & {
  record: { id: string; payload: JsonObject; updatedAt: Date }
  suggestion: AiSuggestion
}

// The gate for both decisions: a student, the slides or a chapter that is not left out, in
// an open phase, and a pending suggestion on its record. Does not require the plan to still include aiHelpers.
export async function changeDraftSuggestion(
  {
    ctx,
    input: { projectId, toolId, suggestionId },
  }: { ctx: ActionContext; input: OneChapterSuggestion },
  change: (inside: HeldDraft) => Promise<void>
): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, roles } = inside

    if (!roles.some(isStudentRole)) {
      throw new EngineError("FORBIDDEN", sourcedSuggestionMessages.onlyStudents)
    }

    if (
      !(isChapter(toolId) || isSlides(toolId)) ||
      (await isLeftOutChapter(transaction, { projectId, toolId }))
    ) {
      throw projectNotFound()
    }

    const refused = await writeRefusal(
      transaction,
      actor,
      { projectId, toolId },
      { hold: true }
    )

    if (refused !== undefined) {
      throw new EngineError("INVALID_STATE", refused)
    }

    const record = await holdChapterRecord(transaction, projectId, toolId)

    if (!record) {
      throw new EngineError("NOT_FOUND", "This suggestion is not there.")
    }

    const suggestion = await holdPending(transaction, {
      id: suggestionId,
      recordId: record.id,
    })

    await change({ ...inside, record, suggestion })
  })
}

// Puts a drafted section into the chapter through saveScreen, in one transaction with
// marking the suggestion accepted. The text always comes from ai_suggestions.
export async function acceptDraftSection({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneChapterSuggestion
  now?: Date
}): Promise<void> {
  await changeDraftSuggestion({ ctx, input }, async (inside) => {
    const { transaction, actor, project, record, suggestion } = inside
    const { projectId, toolId } = input
    const work = await approvedWorkOf(transaction, project)

    const limitations = isMarked(toolId, "L")
      ? await limitationsOf(transaction, project)
      : undefined

    const currentByName = await currentRowsByName(
      transaction,
      projectId,
      work,
      limitations
    )

    const sourcesChanged = !sourcesStillMatch(suggestion.sources, currentByName)

    const why = whyNotAcceptSection(
      {
        heading: suggestion.cells.heading ?? "",
        rowId: suggestion.rowId,
        sourcesChanged,
      },
      sectionsOf(record.payload)
    )

    if (why) {
      throw new EngineError("INVALID_STATE", why)
    }

    const offeredParts = new Set(offeredFrom(work, toolId)?.parts ?? [])
    const values = withAcceptedSection(record.payload, suggestion, offeredParts)

    await saveScreen({
      ctx: { database: transaction, actor },
      input: {
        projectId,
        toolId,
        values,
        expectedUpdatedAt: record.updatedAt,
      },
    })

    await mark(
      inside,
      { id: suggestion.id, recordId: record.id },
      {
        state: "accepted",
        row: suggestion.rowId ?? suggestion.cells.heading ?? "",
      },
      now
    )
  })
}

// Marks a drafted section or slide rejected. Nothing on the screen changes.
export const rejectDraftSection = ({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneChapterSuggestion
  now?: Date
}): Promise<void> =>
  changeDraftSuggestion({ ctx, input }, (inside) =>
    mark(
      inside,
      { id: inside.suggestion.id, recordId: inside.record.id },
      { state: "rejected" },
      now
    )
  )
