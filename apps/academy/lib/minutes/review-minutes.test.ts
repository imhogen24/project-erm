import { describe, expect, it } from "vitest"

import { routes } from "@/lib/project-routes"

import {
  checkReviewMinutes,
  neededReviewForm,
  reviewMinutesSettingFields,
  type FinishedReviewMinutes,
  type FinishedReviewTask,
} from "./review-minutes"

const T1 = new Date("2027-01-10T10:00:00Z")

const T2 = new Date("2027-01-11T10:00:00Z")

const T3 = new Date("2027-01-12T10:00:00Z")

const makeTask = (
  id: string,
  overrides: Partial<FinishedReviewTask> = {}
): FinishedReviewTask => ({
  id,
  kind: "task",
  priority: "High",
  status: "Resolved",
  place: 1,
  ...overrides,
})

const makeReview = (
  overrides: Partial<FinishedReviewMinutes> = {}
): FinishedReviewMinutes => ({
  id: "min-1",
  form: "MIN_TECH_REVIEW",
  state: "finalized",
  title: "AG-1 Review of the Slicer Specification",
  date: "2027-01-11",
  finalizedAt: T2,
  answers: {
    items: [
      { id: "REV-01", gateStatus: "Pass" },
      { id: "REV-02", gateStatus: "Pass" },
    ],
  },
  signOffs: {},
  items: [
    makeTask("ACT-01", { place: 1, priority: "High", status: "Resolved" }),
    makeTask("ACT-02", { place: 2, priority: "High", status: "Resolved" }),
  ],
  ...overrides,
})

const makeDefense = (
  overrides: Partial<FinishedReviewMinutes> = {}
): FinishedReviewMinutes => ({
  id: "def-1",
  form: "MIN_SUPERVISOR_DEFENSE",
  state: "finalized",
  title: "AG-7 Final Capstone Defense",
  date: "2027-04-20",
  finalizedAt: T2,
  answers: {
    questions: [
      { id: "DEF-01", revision: "No" },
      { id: "DEF-02", revision: "No" },
    ],
  },
  signOffs: {
    "DEF-01": { value: "Approved", by: "sup-1", at: T2.toISOString() },
    "DEF-02": { value: "Approved", by: "sup-1", at: T2.toISOString() },
  },
  items: [],
  ...overrides,
})

describe("neededReviewForm", () => {
  it("asks for a defense on the last phase of every route and a technical review on all others", () => {
    for (const route of Object.values(routes)) {
      const last = route.phases.at(-1)!.workbook

      for (const phase of route.phases) {
        expect(neededReviewForm(route.track, phase.workbook)).toBe(
          phase.workbook === last ? "MIN_SUPERVISOR_DEFENSE" : "MIN_TECH_REVIEW"
        )
      }
    }

    expect(neededReviewForm("AC-PD", "02G")).toBe("MIN_SUPERVISOR_DEFENSE")
    expect(neededReviewForm("AC-PR-A", "03H")).toBe("MIN_SUPERVISOR_DEFENSE")
    expect(neededReviewForm("AC-PR-B", "03H")).toBe("MIN_SUPERVISOR_DEFENSE")
    expect(neededReviewForm("AC-RD", "04H")).toBe("MIN_SUPERVISOR_DEFENSE")
    expect(neededReviewForm("AC-PD", "02A")).toBe("MIN_TECH_REVIEW")
  })
})

describe("checkReviewMinutes", () => {
  it("is not ready with no minutes or only a draft", () => {
    expect(checkReviewMinutes("MIN_TECH_REVIEW", [])).toEqual({
      needed: "MIN_TECH_REVIEW",
      neededName: "Technical & Stage-Gate Review",
      isReady: false,
      problems: ["Finish the minutes of this review first."],
    })

    expect(
      checkReviewMinutes("MIN_TECH_REVIEW", [
        makeReview({ state: "draft", finalizedAt: null }),
      ])
    ).toEqual({
      needed: "MIN_TECH_REVIEW",
      neededName: "Technical & Stage-Gate Review",
      isReady: false,
      problems: ["Finish the minutes of this review first."],
    })
  })

  it("ignores other forms and blank pages", () => {
    for (const form of [
      "MIN_DISCOVERY",
      "MIN_KICKOFF",
      "MIN_TEAM_SYNC",
      "MIN_BLANK_PAD",
    ] as const) {
      const result = checkReviewMinutes("MIN_TECH_REVIEW", [
        makeReview({ form }),
      ])

      expect(result.isReady).toBe(false)
      expect(result.found).toBeUndefined()
      expect(result.problems).toEqual([
        "Finish the minutes of this review first.",
      ])
    }
  })

  it("is ready for a finished review with all Pass and High tasks Resolved, finalized or approved", () => {
    const finalized = checkReviewMinutes("MIN_TECH_REVIEW", [
      makeReview({ state: "finalized" }),
    ])

    expect(finalized).toEqual({
      needed: "MIN_TECH_REVIEW",
      neededName: "Technical & Stage-Gate Review",
      found: {
        id: "min-1",
        title: "AG-1 Review of the Slicer Specification",
        date: "2027-01-11",
      },
      isReady: true,
      problems: [],
    })

    const approved = checkReviewMinutes("MIN_TECH_REVIEW", [
      makeReview({ state: "approved" }),
    ])

    expect(approved.isReady).toBe(true)
  })

  it("is ready with Action Req, open Medium task, and open parked topic", () => {
    const result = checkReviewMinutes("MIN_TECH_REVIEW", [
      makeReview({
        answers: {
          items: [
            { id: "REV-01", gateStatus: "Pass" },
            { id: "REV-02", gateStatus: "Action Req" },
          ],
        },
        items: [
          makeTask("ACT-01", { priority: "Medium", status: "Open", place: 1 }),
          {
            id: "PRK-01",
            kind: "parked",
            priority: null,
            status: "Open",
            place: 2,
          },
        ],
      }),
    ])

    expect(result.isReady).toBe(true)
    expect(result.problems).toEqual([])
  })

  it("fails on a Blocked item, and passes once a newer review has none Blocked", () => {
    const blocked = makeReview({
      id: "min-old",
      date: "2027-01-10",
      finalizedAt: T1,
      answers: {
        items: [
          { id: "REV-01", gateStatus: "Pass" },
          { id: "REV-02", gateStatus: "Blocked" },
        ],
      },
    })

    const first = checkReviewMinutes("MIN_TECH_REVIEW", [blocked])

    expect(first.isReady).toBe(false)
    expect(first.problems).toEqual([
      "REV-02 is still blocked. Finish minutes of a new review.",
    ])

    const newer = makeReview({
      id: "min-new",
      title: "AG-1 Follow-Up Review",
      date: "2027-01-12",
      finalizedAt: T3,
    })

    const second = checkReviewMinutes("MIN_TECH_REVIEW", [blocked, newer])

    expect(second.isReady).toBe(true)
    expect(second.found).toEqual({
      id: "min-new",
      title: "AG-1 Follow-Up Review",
      date: "2027-01-12",
    })

    // Tie on meeting date is broken by finalizedAt.
    const sameDayLater = makeReview({
      id: "min-later",
      title: "AG-1 Afternoon Review",
      date: "2027-01-10",
      finalizedAt: T2,
    })

    const third = checkReviewMinutes("MIN_TECH_REVIEW", [blocked, sameDayLater])

    expect(third.isReady).toBe(true)
    expect(third.found?.id).toBe("min-later")
  })

  it("fails on a High task that is Open or In progress, including in an older review", () => {
    const inProgress = checkReviewMinutes("MIN_TECH_REVIEW", [
      makeReview({
        items: [
          makeTask("ACT-01", { priority: "High", status: "In progress" }),
        ],
      }),
    ])

    expect(inProgress.isReady).toBe(false)
    expect(inProgress.problems).toEqual([
      "ACT-01 of AG-1 Review of the Slicer Specification has high priority and is still open.",
    ])

    const older = makeReview({
      id: "min-old",
      title: "AG-1 First Review",
      date: "2027-01-10",
      finalizedAt: T1,
      items: [makeTask("ACT-01", { priority: "High", status: "Open" })],
    })

    const newer = makeReview({
      id: "min-new",
      title: "AG-1 Second Review",
      date: "2027-01-12",
      finalizedAt: T3,
      items: [],
    })

    const combined = checkReviewMinutes("MIN_TECH_REVIEW", [older, newer])

    expect(combined.isReady).toBe(false)
    expect(combined.found?.id).toBe("min-new")
    expect(combined.problems).toEqual([
      "ACT-01 of AG-1 First Review has high priority and is still open.",
    ])
  })

  it("requires minutes finalized after the open change was approved", () => {
    const beforeChange = makeReview({ finalizedAt: T1 })

    const missing = checkReviewMinutes("MIN_TECH_REVIEW", [beforeChange], T2)

    expect(missing.isReady).toBe(false)
    expect(missing.found).toBeUndefined()
    expect(missing.problems).toEqual([
      "Finish minutes of the review of this change first.",
    ])

    const afterChange = makeReview({
      id: "min-after",
      title: "AG-1 Review After Change",
      date: "2027-01-12",
      finalizedAt: T3,
    })

    const ready = checkReviewMinutes(
      "MIN_TECH_REVIEW",
      [beforeChange, afterChange],
      T2
    )

    expect(ready.isReady).toBe(true)
    expect(ready.found?.id).toBe("min-after")
  })

  it("checks Lecturer Critique & Defense for the last phase", () => {
    // Finished technical review does not count for a defense.
    const wrongForm = checkReviewMinutes("MIN_SUPERVISOR_DEFENSE", [
      makeReview(),
    ])

    expect(wrongForm).toEqual({
      needed: "MIN_SUPERVISOR_DEFENSE",
      neededName: "Lecturer Critique & Defense",
      isReady: false,
      problems: ["Finish the minutes of the defense first."],
    })

    // All Approved and no revision needed passes.
    const ok = checkReviewMinutes("MIN_SUPERVISOR_DEFENSE", [makeDefense()])

    expect(ok.isReady).toBe(true)
    expect(ok.found?.id).toBe("def-1")

    // One row Pending fails.
    const pending = checkReviewMinutes("MIN_SUPERVISOR_DEFENSE", [
      makeDefense({
        answers: {
          questions: [
            { id: "DEF-01", revision: "No" },
            { id: "DEF-03", revision: "No" },
          ],
        },
        signOffs: {
          "DEF-01": { value: "Approved", by: "sup-1", at: T2.toISOString() },
        },
      }),
    ])

    expect(pending.isReady).toBe(false)
    expect(pending.problems).toEqual([
      "DEF-03 still needs a revision or your sign-off.",
    ])

    // Revision Req? = Yes fails even if sign-off is Approved.
    const revision = checkReviewMinutes("MIN_SUPERVISOR_DEFENSE", [
      makeDefense({
        answers: {
          questions: [
            { id: "DEF-01", revision: "No" },
            { id: "DEF-03", revision: "Yes" },
          ],
        },
        signOffs: {
          "DEF-01": { value: "Approved", by: "sup-1", at: T2.toISOString() },
          "DEF-03": { value: "Approved", by: "sup-1", at: T2.toISOString() },
        },
      }),
    ])

    expect(revision.isReady).toBe(false)
    expect(revision.problems).toEqual([
      "DEF-03 still needs a revision or your sign-off.",
    ])
  })

  it("caps named rows at five and appends 'and N more'", () => {
    const blockedItems = Array.from({ length: 8 }, (_, index) => ({
      id: `REV-0${index + 1}`,
      gateStatus: "Blocked",
    }))

    const openTasks = Array.from({ length: 8 }, (_, index) =>
      makeTask(`ACT-0${index + 1}`, {
        priority: "High",
        status: "Open",
        place: index + 1,
      })
    )

    const result = checkReviewMinutes("MIN_TECH_REVIEW", [
      makeReview({
        title: "Review",
        answers: { items: blockedItems },
        items: openTasks,
      }),
    ])

    expect(result.problems).toEqual([
      "REV-01, REV-02, REV-03, REV-04, REV-05 and 3 more are still blocked. Finish minutes of a new review.",
      "ACT-01 of Review, ACT-02 of Review, ACT-03 of Review, ACT-04 of Review, ACT-05 of Review and 3 more have high priority and are still open.",
    ])
  })
})

describe("reviewMinutesSettingFields", () => {
  it("requires a reason of at most 500 characters", () => {
    expect(
      reviewMinutesSettingFields.safeParse({ reason: "   " }).error?.issues[0]
        ?.message
    ).toBe("Say why, so the teams know.")

    expect(
      reviewMinutesSettingFields.safeParse({ reason: "x".repeat(501) }).error
        ?.issues[0]?.message
    ).toBe("Use at most 500 characters.")

    expect(
      reviewMinutesSettingFields.safeParse({
        reason: "Every review in this course needs written minutes.",
      }).success
    ).toBe(true)
  })
})
