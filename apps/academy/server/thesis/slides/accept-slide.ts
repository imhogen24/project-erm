import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError } from "@imhogen/engine/errors"

import type { AiSuggestion } from "@/db/schema"
import { PARTS_COLUMN } from "@/lib/offered-work"
import {
  MOST_SLIDES,
  slideMessages,
  slidesOf,
  SLIDES_TABLE,
} from "@/lib/slides"
import { whyNotAcceptSlide } from "@/lib/sourced-suggestions"
import {
  currentRowsByName,
  sourcesStillMatch,
} from "@/server/ai/approved-work/sources-match"
import { saveScreen } from "@/server/phases/save-screen"
import { approvedWorkOf } from "@/server/thesis/approved-work"
import {
  changeDraftSuggestion,
  mark,
  type OneChapterSuggestion,
} from "@/server/thesis/draft/decide-draft"
import { limitationsOf } from "@/server/thesis/limitations"
import { offeredFrom } from "@/server/thesis/offered-work"

import { rowsKept } from "./slides-checks"

// The sheet with an accepted slide at its end, in place of an empty first row. Pure.
export function withAcceptedSlide(
  payload: JsonObject,
  { cells }: Pick<AiSuggestion, "cells">,
  offeredParts: ReadonlySet<string>
): JsonObject {
  const { heading = "", points = "", sources = "", say = "" } = cells
  const part = cells[PARTS_COLUMN] ?? ""

  return {
    ...payload,
    [SLIDES_TABLE]: [
      ...rowsKept(payload),
      {
        heading,
        points,
        ...(offeredParts.has(part) && { [PARTS_COLUMN]: part }),
        sources,
        say,
      },
    ],
  }
}

// Puts a drafted slide into the sheet through saveScreen, in one transaction with marking
// it accepted. What it says always comes from ai_suggestions.
export const acceptDraftedSlide = ({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneChapterSuggestion
  now?: Date
}): Promise<void> =>
  changeDraftSuggestion({ ctx, input }, async (inside) => {
    const { transaction, actor, project, record, suggestion } = inside
    const { projectId, toolId } = input
    const work = await approvedWorkOf(transaction, project)

    const current = await currentRowsByName(
      transaction,
      projectId,
      work,
      await limitationsOf(transaction, project)
    )

    const { heading = "" } = suggestion.cells

    const why =
      whyNotAcceptSlide(
        {
          heading,
          sourcesChanged: !sourcesStillMatch(suggestion.sources, current),
        },
        slidesOf(record.payload)
      ) ??
      (rowsKept(record.payload).length >= MOST_SLIDES
        ? slideMessages.full
        : undefined)

    if (why !== undefined) {
      throw new EngineError("INVALID_STATE", why)
    }

    await saveScreen({
      ctx: { database: transaction, actor },
      input: {
        projectId,
        toolId,
        values: withAcceptedSlide(
          record.payload,
          suggestion,
          new Set(offeredFrom(work, toolId)?.parts)
        ),
        expectedUpdatedAt: record.updatedAt,
      },
    })

    await mark(
      inside,
      { id: suggestion.id, recordId: record.id },
      { state: "accepted", row: heading },
      now
    )
  })
