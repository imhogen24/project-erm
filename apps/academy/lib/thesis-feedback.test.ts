import { describe, expect, it } from "vitest"
import type { z } from "zod"

import {
  answerFeedbackFields,
  askFeedbackAgainFields,
  feedbackFields,
  feedbackId,
  feedbackStatus,
  inFeedbackOrder,
  revisionsFields,
} from "./thesis-feedback"

const TODAY = "2026-12-16"

const fields = feedbackFields({ chapters: ["02G-CH-07"], today: TODAY })

const typed = {
  comment: "Verify the cost.",
  saidBy: "panel",
  chapters: ["02G-CH-07"],
  owners: ["CA", "TE"],
  targetDate: "",
}

type Typed = Partial<Record<keyof typeof typed | "reason", string | string[]>>

const errorsOf = (schema: z.ZodType, values: Typed) => {
  const errors: Record<string, string[]> = {}

  for (const { path, message } of schema.safeParse(values).error?.issues ??
    []) {
    const field = String(path[0])

    errors[field] = [...(errors[field] ?? []), message]
  }

  return errors
}

describe("logging feedback", () => {
  it("takes what the dialog sends, with or without a date", () => {
    expect(errorsOf(fields, typed)).toEqual({})
    expect(errorsOf(fields, { ...typed, targetDate: TODAY })).toEqual({})
  })

  it("asks for the comment, a chapter and an owner on the empty form", () => {
    expect(
      errorsOf(fields, { ...typed, comment: " ", chapters: [], owners: [] })
    ).toEqual({
      comment: ["Write what was said."],
      chapters: ["Pick at least one chapter."],
      owners: ["Pick at least one owner."],
    })
  })

  it.each(["2026-12-15", "2026-02-31", "soon"])(
    "refuses %s as the target date",
    (targetDate) => {
      expect(errorsOf(fields, { ...typed, targetDate })).toEqual({
        targetDate: ["Pick today or a later day."],
      })
    }
  )

  it("refuses a chapter that is left out, and an owner who is no student", () => {
    expect(
      errorsOf(fields, { ...typed, chapters: ["02G-CH-08"], owners: ["SUP"] })
    ).toEqual({
      chapters: ["Pick at least one chapter."],
      owners: ["Pick at least one owner."],
    })
  })

  it("takes 2,000 characters and no more", () => {
    expect(errorsOf(fields, { ...typed, comment: "x".repeat(2000) })).toEqual(
      {}
    )
    expect(errorsOf(fields, { ...typed, comment: "x".repeat(2001) })).toEqual({
      comment: ["Use at most 2000 characters."],
    })
  })
})

it.each([
  [revisionsFields, "Say what needs changing.", 2000],
  [answerFeedbackFields, "Say what you changed.", 2000],
  [askFeedbackAgainFields, "Say what the team should look at.", 1000],
])("a text says what is missing: %#", (schema, message, most) => {
  expect(errorsOf(schema, { reason: "  " })).toEqual({ reason: [message] })
  expect(errorsOf(schema, { reason: "x".repeat(most) })).toEqual({})
  expect(errorsOf(schema, { reason: "x".repeat(most + 1) })).toEqual({
    reason: [`Use at most ${most} characters.`],
  })
})

describe("a point", () => {
  const now = new Date()
  const nothing = { answeredAt: null, askedAgainAt: null, closedAt: null }

  it("is open, answered, asked again and closed", () => {
    expect(feedbackStatus(nothing)).toBe("open")
    expect(feedbackStatus({ ...nothing, answeredAt: now })).toBe("answered")
    expect(
      feedbackStatus({ ...nothing, answeredAt: now, askedAgainAt: now })
    ).toBe("asked_again")
    expect(
      feedbackStatus({ answeredAt: now, askedAgainAt: now, closedAt: now })
    ).toBe("closed")
    expect(feedbackStatus({ ...nothing, closedAt: now })).toBe("closed")
  })

  it("has an ID of two digits or more", () => {
    expect([3, 12, 104].map(feedbackId)).toEqual(["FB-03", "FB-12", "FB-104"])
  })

  it("is listed before the closed ones, then by ID", () => {
    expect(
      inFeedbackOrder([
        { number: 1, status: "closed" },
        { number: 4, status: "open" },
        { number: 2, status: "closed" },
        { number: 3, status: "answered" },
      ]).map(({ number }) => number)
    ).toEqual([3, 4, 1, 2])
  })
})
