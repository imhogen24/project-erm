import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "./testing"
import { people, projects, testPlanReviews } from "./schema"

const database = createTestDatabase()

const NOW = new Date("2026-12-16T09:00:00Z")

let student: string

let supervisor: string

let project: string

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const added = await database
    .insert(people)
    .values([
      { name: "Ama", email: "ama@example.com" },
      { name: "Kofi", email: "kofi@example.com" },
    ])
    .returning()

  const [dryer] = await database
    .insert(projects)
    .values({ name: "Dryer", requestId: "dryer", serviceTrack: "AC-RD" })
    .returning()

  student = added.find(({ name }) => name === "Ama")!.id
  supervisor = added.find(({ name }) => name === "Kofi")!.id
  project = dryer!.id
})

afterAll(async () => {
  await database.pool.end()
})

// The name of the rule that refused it, or nothing for a row that was saved. Any other
// failure is thrown.
const review = (values: Partial<typeof testPlanReviews.$inferInsert> = {}) =>
  database
    .insert(testPlanReviews)
    .values({
      projectId: project,
      workbook: "04F",
      number: 1,
      contentHash: "a",
      askedBy: student,
      askedAt: NOW,
      ...values,
    })
    .then(
      () => undefined,
      (error: { cause?: { constraint?: string } }) => {
        if (!error.cause?.constraint) {
          throw error
        }

        return error.cause.constraint
      }
    )

const decided = () => ({ decidedBy: supervisor, decidedAt: NOW })

describe("a review of a test plan", () => {
  it("is not taken for saved when it fails for another reason", async () => {
    // Not an ID, which no rule with a name refuses.
    await expect(review({ projectId: "none" })).rejects.toThrow()
  })

  it("has a person and a time for every decision", async () => {
    const RULE = "test_plan_reviews_decided"

    expect(await review({ decision: "approved" })).toBe(RULE)
    expect(await review({ decision: "approved", decidedAt: NOW })).toBe(RULE)
    expect(await review(decided())).toBe(RULE)
    expect(await review({ decision: "approved", ...decided() })).toBeUndefined()
  })

  it("is never decided by who asked", async () => {
    expect(
      await review({ decision: "approved", ...decided(), decidedBy: student })
    ).toBe("test_plan_reviews_not_own")
  })

  it("says what to change on a request for changes, and only there", async () => {
    const RULE = "test_plan_reviews_comment"
    const changes = { decision: "changes", ...decided() } as const

    expect(await review(changes)).toBe(RULE)
    expect(await review({ ...changes, comment: "" })).toBe(RULE)
    expect(await review({ ...changes, comment: "x".repeat(2001) })).toBe(RULE)
    expect(
      await review({ decision: "approved", ...decided(), comment: "Good" })
    ).toBe(RULE)
    expect(
      await review({ ...changes, comment: "x".repeat(2000) })
    ).toBeUndefined()
  })

  it("waits once at most, and has a number of its own", async () => {
    expect(await review()).toBeUndefined()
    expect(await review({ number: 2 })).toBe("test_plan_reviews_waiting_unique")
    expect(await review({ number: 2, replacedAt: NOW })).toBeUndefined()
    expect(
      await review({ number: 2, decision: "approved", ...decided() })
    ).toBe("test_plan_reviews_number_unique")
  })

  it("is taken back only while nobody decided it", async () => {
    expect(
      await review({ decision: "approved", ...decided(), replacedAt: NOW })
    ).toBe("test_plan_reviews_replaced")
  })
})
