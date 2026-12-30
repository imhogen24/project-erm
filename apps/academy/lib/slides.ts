import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  drawingValue,
  type DrawingValue,
} from "@imhogen/engine/fields/drawing-value"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { chapterMessages } from "@/lib/chapter-problems"
import { tableOf } from "@/lib/gate"
import { PARTS_COLUMN, type Offered } from "@/lib/offered-work"

// What the screen Defence slides holds and what is wrong with it, on its page as it is
// typed and in its PDF. Nothing here stops a draft from being saved.

export const SLIDES_TABLE = "slides"

export const MOST_SLIDES = 40

export const SLIDE_HEADING = 80

export const MOST_POINTS = 6

export const LONGEST_POINT = 140

export const SLIDE_SOURCES = 200

export const LONGEST_SAY = 1500

export const slideMessages = {
  full: `Use at most ${MOST_SLIDES} slides.`,
  heading: "Add a heading.",
  tooManyPoints: `Use at most ${MOST_POINTS} points.`,
  longPoint: `Keep each point under ${LONGEST_POINT} characters.`,
  onePart: "Pick one part.",
  both: "Pick a part or add a picture, not both.",
} as const

export type Slide = {
  heading: string
  points: string[]
  // The code of the part of approved work, or none.
  part?: string
  // More than one can only come from imported data.
  picks: string[]
  picture?: DrawingValue
  sources: string
  say: string
}

const text = z.string().catch("")

const picture = drawingValue.optional().catch(undefined)

// One point on each line. An empty line is none.
export const pointsOf = (typed: string): string[] =>
  typed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "")

function slideOf(row: JsonObject): Slide {
  const picks = picksOf(text.parse(row[PARTS_COLUMN]))

  return {
    heading: text.parse(row.heading).trim(),
    points: pointsOf(text.parse(row.points)),
    part: picks[0],
    picks,
    picture: picture.parse(row.picture ?? undefined),
    sources: text.parse(row.sources).trim(),
    say: text.parse(row.say).trim(),
  }
}

// Every row, also an empty one.
export const slidesOf = (payload: JsonObject | undefined): Slide[] =>
  tableOf(payload, SLIDES_TABLE).map(slideOf)

const isBlank = ({
  heading,
  points,
  picks,
  picture: drawn,
  sources,
  say,
}: Slide) =>
  heading === "" &&
  points.length === 0 &&
  picks.length === 0 &&
  !drawn &&
  sources === "" &&
  say === ""

export const isBlankSlide = (row: JsonObject) => isBlank(slideOf(row))

// The slides somebody wrote something on, which are those of the PDF.
export const writtenSlides = (payload: JsonObject | undefined): Slide[] =>
  slidesOf(payload)
    .slice(0, MOST_SLIDES)
    .filter((slide) => !isBlank(slide))

const tooLong = (typed: string, most: number) =>
  typed.length > most && chapterMessages.tooLong(most)

// `offered` is the approved work a slide may pick, once somebody read it.
export function slideProblems(
  values: JsonObject,
  offered?: Offered
): FieldError[] {
  const slides = slidesOf(values)

  const ofRows = slides.flatMap((slide, row) => {
    const { heading, points, picks } = slide

    const found: [column: string, message: string | false][] = [
      [
        "heading",
        heading === ""
          ? slideMessages.heading
          : tooLong(heading, SLIDE_HEADING),
      ],
      [
        "points",
        points.length > MOST_POINTS
          ? slideMessages.tooManyPoints
          : points.some((point) => point.length > LONGEST_POINT) &&
            slideMessages.longPoint,
      ],
      [
        PARTS_COLUMN,
        offered && picks.some((pick) => !offered.parts.includes(pick))
          ? chapterMessages.gonePart
          : picks.length > 1 && slideMessages.onePart,
      ],
      [
        "picture",
        picks.length > 0 && slide.picture !== undefined && slideMessages.both,
      ],
      ["sources", tooLong(slide.sources, SLIDE_SOURCES)],
      ["say", tooLong(slide.say, LONGEST_SAY)],
    ]

    return found.flatMap(([column, message]) =>
      message ? [{ field: SLIDES_TABLE, row, column, message }] : []
    )
  })

  return [
    ...ofRows,
    ...(slides.length > MOST_SLIDES
      ? [{ field: SLIDES_TABLE, message: slideMessages.full }]
      : []),
  ]
}
