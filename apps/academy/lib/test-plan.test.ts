import { describe, expect, it } from "vitest"

import { planReviewOf, type PlanReview } from "./test-plan"

const row = (
  number: number,
  contentHash: string,
  decision: PlanReview["decision"] = null,
  replacedAt: Date | null = null
): PlanReview => ({
  number,
  contentHash,
  decision,
  comment: decision === "changes" ? "Add a run." : null,
  replacedAt,
})

const TAKEN_BACK = new Date("2026-12-10T09:00:00Z")

describe("where a test plan stands", () => {
  it.each([
    ["nobody asked", "a", [], "not_asked"],
    ["nobody started it", undefined, [row(1, "a")], "not_asked"],
    ["it waits", "a", [row(1, "a")], "waiting"],
    ["another content waits", "b", [row(1, "a")], "not_asked"],
    [
      "an edit took the request back",
      "a",
      [row(1, "a", null, TAKEN_BACK)],
      "not_asked",
    ],
    ["it was approved", "a", [row(1, "a", "approved")], "approved"],
    ["it changed since", "b", [row(1, "a", "approved")], "changed"],
    [
      "it needs changes and was edited",
      "b",
      [row(1, "a", "changes")],
      "changes",
    ],
    [
      "the latest decision about the content, in any order of the rows",
      "a",
      [row(3, "a", "changes"), row(1, "a", "approved"), row(2, "b", "changes")],
      "changes",
    ],
    [
      "an earlier content is back whose approval stands",
      "a",
      [row(1, "a", "approved"), row(2, "b", "changes")],
      "approved",
    ],
    [
      "it was sent again after changes were asked",
      "a",
      [row(1, "a", "changes"), row(2, "a")],
      "waiting",
    ],
  ] as const)("%s", (_, hash, rows, state) => {
    expect(planReviewOf(hash, rows).state).toBe(state)
  })

  it("gives the request or the decision that counts", () => {
    const rows = [row(1, "a", "changes"), row(2, "b", "approved")]

    expect(planReviewOf("a", rows).row?.number).toBe(1)
    expect(planReviewOf("c", rows).row?.number).toBe(2)
  })
})
