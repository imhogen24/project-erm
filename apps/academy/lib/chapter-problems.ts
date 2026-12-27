import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  drawingValue,
  type DrawingValue,
} from "@imhogen/engine/fields/drawing-value"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import { isPageCount, MOST_PAGES, type PlacedChapter } from "@/lib/thesis"

// What a chapter of the thesis holds and what is wrong with it beyond the fields' own
// rules, on its page as it is typed, on the server and in the phase's count.

export const HEADING_LENGTH = 200

export const TEXT_LENGTH = 20_000

export const chapterMessages = {
  heading: "Enter a heading.",
  empty: "Write a text or add a picture.",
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
  picture?: DrawingValue
  caption: string
}

// A chapter as the thesis has it, read by server/thesis/read-thesis.ts.
export type ThesisChapter = PlacedChapter & {
  // Nobody started it, or it is left out, while there is none.
  recordId?: string
  isStarted: boolean
  cover?: DrawingValue
  sections: Section[]
  // The team's estimate.
  pages?: number
}

export const sectionsOf = (payload: JsonObject | undefined): Section[] =>
  tableOf(payload, "sections").map((row) => ({
    heading: text.parse(row.heading).trim(),
    text: text.parse(row.text).trim(),
    picture: picture.parse(row.picture ?? undefined),
    caption: text.parse(row.caption).trim(),
  }))

export const coverOf = (payload: JsonObject | undefined) =>
  picture.parse(payload?.cover ?? undefined)

// The estimate, once it is one: the total adds no half page.
export function pagesOf(payload: JsonObject | undefined): number | undefined {
  const pages = number.parse(payload?.pages ?? undefined)

  return pages !== undefined && isPageCount(pages) ? pages : undefined
}

export function chapterProblems(values: JsonObject): FieldError[] {
  const sections = sectionsOf(values).flatMap((section, row) => {
    const found: [column: string, message: string | false][] = [
      ["heading", section.heading === "" && chapterMessages.heading],
      [
        "heading",
        section.heading.length > HEADING_LENGTH &&
          chapterMessages.tooLong(HEADING_LENGTH),
      ],
      [
        "text",
        section.text === "" && !section.picture && chapterMessages.empty,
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

  return [
    ...sections,
    ...sources,
    ...(pages !== undefined && !isPageCount(pages)
      ? [{ field: "pages", message: chapterMessages.pages }]
      : []),
  ]
}
