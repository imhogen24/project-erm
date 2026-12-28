import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  drawingValue,
  type DrawingValue,
} from "@imhogen/engine/fields/drawing-value"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import {
  FILES_FIELD,
  MOST_FILES,
  MOST_PARTS,
  PARTS_COLUMN,
  type Offered,
} from "@/lib/offered-work"
import { isPageCount, MOST_PAGES } from "@/lib/thesis"

// What a chapter of the thesis holds and what is wrong with it beyond the fields' own
// rules, on its page as it is typed, on the server and in the phase's count.

export const HEADING_LENGTH = 200

export const TEXT_LENGTH = 20_000

export const chapterMessages = {
  heading: "Enter a heading.",
  empty: "Write a text, pick approved work or add a picture.",
  noPart: "Pick at least one part of the approved work.",
  gonePart: "This is no longer approved work. Remove it.",
  goneFile: "This file is no longer in the approved work. Remove it.",
  tooManyParts: `Pick at most ${MOST_PARTS} parts.`,
  tooManyFiles: `Pick at most ${MOST_FILES} files.`,
  caption: "Say what the picture shows.",
  source: "Enter the source.",
  pages: `Enter a whole number from 1 to ${MOST_PAGES}.`,
  tooLong: (most: number) =>
    `Use at most ${most.toLocaleString("en-US")} characters.`,
} as const

const text = z.string().catch("")

const number = z.number().optional().catch(undefined)

const picture = drawingValue.optional().catch(undefined)

export type Section = {
  heading: string
  text: string
  // The codes of the parts of approved work picked in it.
  picks: string[]
  picture?: DrawingValue
  caption: string
}

export const sectionsOf = (payload: JsonObject | undefined): Section[] =>
  tableOf(payload, "sections").map((row) => ({
    heading: text.parse(row.heading).trim(),
    text: text.parse(row.text).trim(),
    picks: picksOf(text.parse(row[PARTS_COLUMN])),
    picture: picture.parse(row.picture ?? undefined),
    caption: text.parse(row.caption).trim(),
  }))

export const coverOf = (payload: JsonObject | undefined) =>
  picture.parse(payload?.cover ?? undefined)

// The picture beside the cover (`secondPicture` in workbooks/thesis-chapter.ts).
export const besideCoverOf = (payload: JsonObject | undefined) =>
  picture.parse(payload?.secondPicture ?? undefined)

// The codes of the files the appendix attaches.
export const filesOf = (payload: JsonObject | undefined): string[] =>
  picksOf(text.parse(payload?.[FILES_FIELD]))

// What the chapter marked R refers to: the keys of the standards and methods picked, and
// the other sources as they were typed.
export type References = { standards: string[]; sources: string[] }

export const referencesOf = (payload: JsonObject | undefined): References => ({
  standards: picksOf(text.parse(payload?.standards)),
  sources: tableOf(payload, "sources").flatMap((row) => {
    const source = text.parse(row.source).trim()

    return source === "" ? [] : [source]
  }),
})

// The estimate, once it is one: the total adds no half page.
export function pagesOf(payload: JsonObject | undefined): number | undefined {
  const pages = number.parse(payload?.pages ?? undefined)

  return pages !== undefined && isPageCount(pages) ? pages : undefined
}

// What is wrong with the picks of a list, the first thing first.
const wrongPicks = (
  picks: readonly string[],
  offered: readonly string[] | undefined,
  { gone, tooMany, most }: { gone: string; tooMany: string; most: number }
): string | false =>
  offered && picks.some((pick) => !offered.includes(pick))
    ? gone
    : picks.length > most && tooMany

// `offered` is the approved work it may pick, once somebody read it.
export function chapterProblems(
  values: JsonObject,
  offered?: Offered
): FieldError[] {
  const written = sectionsOf(values)

  const sections = written.flatMap((section, row) => {
    const found: [column: string, message: string | false][] = [
      ["heading", section.heading === "" && chapterMessages.heading],
      [
        "heading",
        section.heading.length > HEADING_LENGTH &&
          chapterMessages.tooLong(HEADING_LENGTH),
      ],
      [
        "text",
        section.text === "" &&
          section.picks.length === 0 &&
          !section.picture &&
          chapterMessages.empty,
      ],
      [
        PARTS_COLUMN,
        wrongPicks(section.picks, offered?.parts, {
          gone: chapterMessages.gonePart,
          tooMany: chapterMessages.tooManyParts,
          most: MOST_PARTS,
        }),
      ],
      [
        "text",
        section.text.length > TEXT_LENGTH &&
          chapterMessages.tooLong(TEXT_LENGTH),
      ],
      [
        "caption",
        section.caption === "" &&
          section.picture !== undefined &&
          chapterMessages.caption,
      ],
      [
        "caption",
        section.caption.length > HEADING_LENGTH &&
          chapterMessages.tooLong(HEADING_LENGTH),
      ],
    ]

    return found.flatMap(([column, message]) =>
      message ? [{ field: "sections", row, column, message }] : []
    )
  })

  const sources = tableOf(values, "sources").flatMap((each, row) =>
    text.parse(each.source).trim() === ""
      ? [
          {
            field: "sources",
            row,
            column: "source",
            message: chapterMessages.source,
          },
        ]
      : []
  )

  const pages = number.parse(values.pages ?? undefined)

  const files = wrongPicks(filesOf(values), offered?.files, {
    gone: chapterMessages.goneFile,
    tooMany: chapterMessages.tooManyFiles,
    most: MOST_FILES,
  })

  return [
    ...sections,
    ...(offered?.needsPart && written.every(({ picks }) => picks.length === 0)
      ? [{ field: "sections", message: chapterMessages.noPart }]
      : []),
    ...sources,
    ...(files ? [{ field: FILES_FIELD, message: files }] : []),
    ...(pages !== undefined && !isPageCount(pages)
      ? [{ field: "pages", message: chapterMessages.pages }]
      : []),
  ]
}
