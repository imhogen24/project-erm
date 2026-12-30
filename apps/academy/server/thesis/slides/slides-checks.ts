import type { AiSuggestion } from "@/db/schema"
import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf } from "@/lib/gate"
import { PARTS_COLUMN } from "@/lib/offered-work"
import {
  isBlankSlide,
  LONGEST_POINT,
  LONGEST_SAY,
  MOST_POINTS,
  MOST_SLIDES,
  pointsOf,
  SLIDE_HEADING,
  SLIDE_SOURCES,
  slidesOf,
  SLIDES_TABLE,
} from "@/lib/slides"
import { sameHeading } from "@/lib/sourced-suggestions"
import {
  backedParagraphs,
  isBackedByRows,
  oneLine,
  shortSourcesOf,
  sourcesOf,
} from "@/server/ai/approved-work/paragraphs"
import type { ApprovedRow } from "@/server/ai/approved-work/rows"
import { sourceOf } from "@/server/thesis/draft/chapter-checks"
import type { Drafted } from "@/server/thesis/draft/draft-from-work"

import { MOST_DRAFTED, type AiSlides } from "./slides-schema"

// Goes through the slides the AI drafted, one by one, and keeps only what rests on
// approved work and what the sheet does not have yet. The AI is not trusted. Pure.

type Against = {
  rowByKey: ReadonlyMap<string, ApprovedRow>
  // The codes the list of the sheet offers.
  offered: ReadonlySet<string>
  // The sheet as it is now.
  payload: JsonObject | undefined
  // Every suggestion there ever was for it.
  earlier: readonly Pick<AiSuggestion, "state" | "cells">[]
}

const together = (heading = "", points = "") =>
  [sameHeading(heading), ...pointsOf(points).map(oneLine)].join("\n")

// The rows the sheet will have once one slide is accepted, without that one: an empty
// first row is replaced.
export const rowsKept = (payload: JsonObject | undefined): JsonObject[] => {
  const rows = tableOf(payload, SLIDES_TABLE)

  return rows.length > 0 && isBlankSlide(rows[0]!) ? rows.slice(1) : rows
}

// How many slides the sheet has room for, beside those that wait to be decided.
export const roomFor = (
  payload: JsonObject | undefined,
  earlier: readonly Pick<AiSuggestion, "state">[]
): number =>
  Math.max(
    0,
    MOST_SLIDES -
      rowsKept(payload).length -
      earlier.filter(({ state }) => state === "pending").length
  )

export function checkedSlides(
  { slides: drafted }: AiSlides,
  { rowByKey, offered, payload, earlier }: Against
): Drafted[] {
  const waiting = earlier.filter(({ state }) => state === "pending")

  const taken = new Set([
    ...slidesOf(payload).map(({ heading }) => sameHeading(heading)),
    ...waiting.map(({ cells }) => sameHeading(cells.heading)),
  ])

  const rejected = new Set(
    earlier
      .filter(({ state }) => state === "rejected")
      .map(({ cells }) => together(cells.heading, cells.points))
  )

  const kept: Drafted[] = []

  for (const { heading: given, points: written, part, say: said } of drafted) {
    const heading = oneLine(given)

    const points = backedParagraphs(written, rowByKey)
      .filter(({ text }) => text.length <= LONGEST_POINT)
      .slice(0, MOST_POINTS)

    const rows = [...new Set(points.flatMap((each) => each.rows))]
    const text = points.map((each) => each.text).join("\n")

    if (
      heading === "" ||
      heading.length > SLIDE_HEADING ||
      points.length === 0 ||
      !isBackedByRows(heading, rows) ||
      taken.has(sameHeading(heading)) ||
      rejected.has(together(heading, text))
    ) {
      continue
    }

    const [say] = backedParagraphs([said], rowByKey).filter(
      (each) => each.text.length <= LONGEST_SAY
    )

    // What to say rests on its rows too, so it is not accepted once they changed.
    const restsOn = [...new Set([...rows, ...(say?.rows ?? [])])]

    taken.add(sameHeading(heading))
    kept.push({
      tableKey: SLIDES_TABLE,
      rowId: null,
      cells: {
        heading,
        points: text,
        [PARTS_COLUMN]: offered.has(part) ? part : "",
        sources: shortSourcesOf(rows, SLIDE_SOURCES),
        say: say?.text ?? "",
      },
      held: {},
      quote: sourcesOf(rows),
      sources: restsOn.map(sourceOf),
    })
  }

  return kept.slice(0, Math.min(MOST_DRAFTED, roomFor(payload, earlier)))
}
