import { z } from "zod"

import {
  feedbackPartNames,
  feedbackRoleNames,
  type AppFeedbackPart,
  type AppFeedbackRole,
} from "@/lib/app-feedback"

// A quote: a few of a writer's own words, which the public reads beside their role and
// institution, never their name.

export const QUOTE_LENGTH = 600

export const quoteMessages = {
  empty: "Write the quote.",
  tooLong: `Use at most ${QUOTE_LENGTH} characters.`,
  notTheirs: 'Use words of "What works well" exactly as they are written.',
}

export const INDEPENDENT_TEAM = "Independent team"

// Line breaks and several spaces count as one space.
const plainSpaces = (text: string) => text.replaceAll(/\s+/g, " ").trim()

const LETTER = String.raw`[\p{L}\p{N}\p{M}]`

// Where a cut, written as \0, goes through a word. "load-bearing", "don't" and "2.5" are
// each one word, or a quote could turn 2.5 into 5.
const THROUGH_WORD = new RegExp(
  [
    `${LETTER}\\0${LETTER}`,
    `${LETTER}\\0['’-]${LETTER}`,
    `${LETTER}['’-]\\0${LETTER}`,
    String.raw`\p{N}\0[.,:]\p{N}`,
    String.raw`\p{N}[.,:]\0\p{N}`,
  ].join("|"),
  "u"
)

const cutsWord = (before: string, after: string) =>
  THROUGH_WORD.test(`${before.slice(-4)}\0${after.slice(0, 4)}`)

// The quote as the public reads it, with "…" where words were left out, or nothing when it
// is not word for word in the text, or starts or ends inside a word.
export function quoteFrom(text: string, typed: string): string | undefined {
  const whole = plainSpaces(text)
  const quote = plainSpaces(typed)

  if (quote === "") {
    return undefined
  }

  for (
    let at = whole.indexOf(quote);
    at !== -1;
    at = whole.indexOf(quote, at + 1)
  ) {
    const before = whole.slice(0, at)
    const after = whole.slice(at + quote.length)

    if (!cutsWord(before, quote + after) && !cutsWord(before + quote, after)) {
      return `${before === "" ? "" : "…"}${quote}${after === "" ? "" : "…"}`
    }
  }

  return undefined
}

// The field of Publish quote, for the feedback with this text.
export const quoteFields = (worksWell: string) =>
  z.object({
    quote: z
      .string(quoteMessages.empty)
      .transform(plainSpaces)
      .pipe(
        z
          .string()
          .min(1, { error: quoteMessages.empty, abort: true })
          .max(QUOTE_LENGTH, { error: quoteMessages.tooLong, abort: true })
          .refine(
            (quote) => quoteFrom(worksWell, quote) !== undefined,
            quoteMessages.notTheirs
          )
      ),
  })

export type QuoteFields = z.input<ReturnType<typeof quoteFields>>

// What the dialog starts with: the whole text, where it fits.
export const quoteToStartWith = (worksWell: string) =>
  worksWell.length > QUOTE_LENGTH ? "" : worksWell

// What stands beside a quote: "Student, Mechanical at KNUST · Product design". Getting
// started says nothing of the work, so it is left out.
export const besideQuote = ({
  role,
  institution,
  part,
}: {
  role: AppFeedbackRole
  institution: string | null
  part: AppFeedbackPart
}) =>
  [
    [feedbackRoleNames[role], institution].filter(Boolean).join(", "),
    ...(part === "getting_started" ? [] : [feedbackPartNames[part]]),
  ].join(" · ")
