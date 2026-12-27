import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "./testing"
import { chapterReviews, defenceFeedback, people, projects } from "./schema"

const database = createTestDatabase()

const NOW = new Date("2026-12-16T09:00:00Z")

let person: string

let project: string

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const [ama] = await database
    .insert(people)
    .values({ name: "Ama", email: "ama@example.com" })
    .returning()

  const [peeler] = await database
    .insert(projects)
    .values({
      name: "Cassava peeler",
      requestId: "peeler",
      serviceTrack: "AC-PD",
    })
    .returning()

  person = ama!.id
  project = peeler!.id
})

afterAll(async () => {
  await database.pool.end()
})

// The name of the rule that refused it, or nothing.
const refusedBy = (change: Promise<unknown>) =>
  change.then(
    () => undefined,
    ({ cause }: { cause?: { constraint?: string } }) => cause?.constraint
  )

const review = (values: Partial<typeof chapterReviews.$inferInsert> = {}) =>
  refusedBy(
    database.insert(chapterReviews).values({
      projectId: project,
      toolId: "02G-CH-03",
      number: 1,
      contentHash: "a",
      sources: [],
      handedOverBy: person,
      handedOverAt: NOW,
      ...values,
    })
  )

const decided = () => ({ decidedBy: person, decidedAt: NOW })

describe("a review of a chapter", () => {
  it("has a person and a time for every decision", async () => {
    const RULE = "chapter_reviews_decided"

    expect(await review({ decision: "approved" })).toBe(RULE)
    expect(await review({ decision: "approved", decidedAt: NOW })).toBe(RULE)
    expect(await review({ decision: "approved", decidedBy: person })).toBe(RULE)
    expect(await review(decided())).toBe(RULE)
    expect(await review({ decision: "approved", ...decided() })).toBeUndefined()
  })

  it("has a text for revisions, and only then", async () => {
    const RULE = "chapter_reviews_comment"

    expect(await review({ decision: "revisions", ...decided() })).toBe(RULE)
    expect(
      await review({ decision: "approved", comment: "Good", ...decided() })
    ).toBe(RULE)
    expect(await review({ comment: "Good" })).toBe(RULE)
  })

  it("waits once for each chapter, and has each number once", async () => {
    expect(await review()).toBeUndefined()
    expect(await review({ number: 2 })).toBe("chapter_reviews_waiting_unique")
    expect(
      await review({ number: 1, decision: "approved", ...decided() })
    ).toBe("chapter_reviews_number_unique")
    expect(await review({ number: 2, replacedAt: NOW })).toBeUndefined()
    expect(await review({ toolId: "02G-CH-04" })).toBeUndefined()
  })

  it("is decided or replaced, never both", async () => {
    expect(
      await review({ decision: "approved", replacedAt: NOW, ...decided() })
    ).toBe("chapter_reviews_replaced")
  })
})

const point = (values: Partial<typeof defenceFeedback.$inferInsert> = {}) =>
  refusedBy(
    database.insert(defenceFeedback).values({
      projectId: project,
      number: 1,
      loggedBy: person,
      loggedAt: NOW,
      saidBy: "panel",
      comment: "Verify the cost.",
      chapters: ["02G-CH-07"],
      owners: ["CA"],
      ...values,
    })
  )

describe("a point of feedback", () => {
  it("has each number once in a project", async () => {
    expect(await point()).toBeUndefined()
    expect(await point()).toBe("defence_feedback_number_unique")
    expect(await point({ number: 2 })).toBeUndefined()
  })

  it("is about a chapter and a student role", async () => {
    const RULE = "defence_feedback_about"

    expect(await point({ chapters: [] })).toBe(RULE)
    expect(await point({ owners: [] })).toBe(RULE)
    expect(await point({ owners: ["SUP"] })).toBe(RULE)
  })

  it("has a person and a time for every step", async () => {
    expect(await point({ answer: "Done" })).toBe("defence_feedback_answer")
    expect(await point({ closedAt: NOW })).toBe("defence_feedback_closed")
    expect(await point({ closedBy: person })).toBe("defence_feedback_closed")
    // Asked again about nothing.
    expect(
      await point({
        askedAgain: "Which table?",
        askedAgainBy: person,
        askedAgainAt: NOW,
      })
    ).toBe("defence_feedback_asked_again")
  })
})
