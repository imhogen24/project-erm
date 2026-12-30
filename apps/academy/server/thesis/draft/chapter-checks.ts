import { joinPicks } from "@imhogen/engine/fields/multi-pick"

import type { SuggestedCells, SuggestionSource } from "@/db/ai-lists"
import type { AiSuggestion } from "@/db/schema"
import type { Section } from "@/lib/chapter-problems"
import { MOST_PARTS, PARTS_COLUMN } from "@/lib/offered-work"
import {
  isBackedByRows,
  oneLine,
  sourcedParagraphs,
  sourcesOf,
} from "@/server/ai/approved-work/paragraphs"
import { rowName, type ApprovedRow } from "@/server/ai/approved-work/rows"

import {
  LONGEST_HEADING,
  LONGEST_TEXT,
  MOST_PARAGRAPHS,
  MOST_SECTIONS,
  type AiChapter,
} from "./chapter-schema"

// Goes through the sections the AI drafted, one by one, and keeps only what rests on
// approved work and what the chapter does not have yet. The AI is not trusted. Pure.

export type DraftedSection = {
  tableKey: "sections"
  // The heading of the empty section it fills, as that has it, or none for a new one.
  rowId: string | null
  cells: SuggestedCells
  held: SuggestedCells
  quote: string
  sources: SuggestionSource[]
}

type Against = {
  rowByKey: ReadonlyMap<string, ApprovedRow>
  // The codes the chapter's list offers.
  offered: ReadonlySet<string>
  // The chapter's sections as they are now.
  sections: readonly Section[]
  // Every suggestion there ever was for it.
  earlier: readonly Pick<AiSuggestion, "state" | "cells">[]
}

const sameHeading = (text = "") => oneLine(text).toLowerCase()

const together = (heading = "", text = "") =>
  `${sameHeading(heading)}\n${oneLine(text)}`

export const sourceOf = ({ toolId, part, cells, ...row }: ApprovedRow) => ({
  name: rowName(row),
  ...(toolId !== undefined && { toolId }),
  ...(part !== undefined && { part }),
  cells,
})

export function checkedSections(
  { sections: drafted }: AiChapter,
  { rowByKey, offered, sections, earlier }: Against
): DraftedSection[] {
  const taken = new Set([
    ...sections
      .filter(({ text }) => text !== "")
      .map(({ heading }) => sameHeading(heading)),
    ...earlier
      .filter(({ state }) => state === "pending")
      .map(({ cells }) => sameHeading(cells.heading)),
  ])

  const rejected = new Set(
    earlier
      .filter(({ state }) => state === "rejected")
      .map(({ cells }) => together(cells.heading, cells.text))
  )

  const kept: DraftedSection[] = []

  for (const { heading: given, paragraphs, parts } of drafted) {
    const heading = oneLine(given)

    const backed = sourcedParagraphs(paragraphs, rowByKey).slice(
      0,
      MOST_PARAGRAPHS
    )

    const rows = [...new Set(backed.flatMap((each) => each.rows))]
    const text = backed.map((each) => each.text).join("\n\n")

    if (
      heading === "" ||
      heading.length > LONGEST_HEADING ||
      text === "" ||
      text.length > LONGEST_TEXT ||
      !isBackedByRows(heading, rows) ||
      taken.has(sameHeading(heading)) ||
      rejected.has(together(heading, text))
    ) {
      continue
    }

    const empty = sections.find(
      (section) => sameHeading(section.heading) === sameHeading(heading)
    )

    const picks = joinPicks(
      [...new Set(parts)]
        .filter((code) => offered.has(code))
        .slice(0, MOST_PARTS)
    )

    taken.add(sameHeading(heading))
    kept.push({
      tableKey: "sections",
      rowId: empty?.heading ?? null,
      cells: {
        heading: empty?.heading ?? heading,
        text,
        [PARTS_COLUMN]: picks,
      },
      held: {
        heading: empty?.heading ?? "",
        text: "",
        [PARTS_COLUMN]: joinPicks(empty?.picks ?? []),
      },
      quote: sourcesOf(rows),
      sources: rows.map(sourceOf),
    })
  }

  return kept.slice(0, MOST_SECTIONS)
}
