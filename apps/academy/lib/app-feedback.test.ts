import { describe, expect, it } from "vitest"

import {
  appFeedbackState,
  averageText,
  feedbackFields,
  feedbackQuery,
  feedbackStateFilters,
  firstWords,
  partOfTrack,
  receivedFeedbackAddress,
  type FeedbackForm,
} from "./app-feedback"

const FORM: FeedbackForm = {
  role: "student",
  projectId: "",
  groupId: "",
  part: "research",
  phase: "",
  rating: "4",
  worksWell: "The checks",
  toImprove: "",
  fileId: "",
  allowsQuote: false,
}

const wrongIn = (change: Partial<FeedbackForm>) =>
  Object.fromEntries(
    (feedbackFields.safeParse({ ...FORM, ...change }).error?.issues ?? []).map(
      ({ path, message }) => [path.join("."), message]
    )
  )

describe("the average rating", () => {
  it.each([
    [[5, 4, 4, 2], "3.8"],
    [[5, 4], "4.5"],
    [[4], "4.0"],
    // 4.25 and 4.35: a half goes up, which 4.35.toFixed(1) does not.
    [[5, 4, 4, 4], "4.3"],
    [[...Array(13).fill(4), ...Array(7).fill(5)], "4.4"],
    [[], "-"],
  ])("of %j is %s", (each: number[], says) => {
    expect(
      averageText({
        sum: each.reduce((sum, one) => sum + one, 0),
        count: each.length,
      })
    ).toBe(says)
  })
})

describe("what is sent", () => {
  it("needs a role, a part and a rating, each with its words", () => {
    expect(wrongIn({ role: "", part: "", rating: "" })).toEqual({
      role: "Choose your role.",
      part: "Choose a part.",
      rating: "Choose a rating.",
    })
    expect(wrongIn({ rating: "6" })).toEqual({ rating: "Choose a rating." })
  })

  it("needs one of the two texts, and marks both without", () => {
    const words = "Write what works well or what needs to improve."

    expect(wrongIn({ worksWell: " \n " })).toEqual({
      worksWell: words,
      toImprove: words,
    })
    expect(wrongIn({ worksWell: "", toImprove: "The list" })).toEqual({})
  })

  it("says everything that is wrong at once", () => {
    expect(
      Object.keys(
        wrongIn({ role: "association_contact", rating: "", worksWell: "" })
      ).toSorted()
    ).toEqual(["groupId", "rating", "toImprove", "worksWell"])
    expect(Object.keys(wrongIn({ worksWell: "a".repeat(2001) }))).toEqual([
      "worksWell",
    ])
  })

  it("takes 2000 characters in a text and no more", () => {
    expect(wrongIn({ worksWell: "a".repeat(2000) })).toEqual({})
    expect(wrongIn({ worksWell: "a".repeat(2001) })).toEqual({
      worksWell: "Use at most 2000 characters.",
    })
  })

  it("needs the department or association of a contact", () => {
    expect(wrongIn({ role: "department_contact" })).toEqual({
      groupId: "Choose the department or association.",
    })
  })
})

it("puts each route in its part of Academy", () => {
  expect(
    (["AC-PD", "AC-PR-A", "AC-PR-B", "AC-RD"] as const).map(partOfTrack)
  ).toEqual(["product_design", "process_design", "process_design", "research"])
})

it("is published only while quotes are on, and otherwise reviewed or new", () => {
  const reviewedAt = new Date()

  expect(appFeedbackState({ quote: "a", reviewedAt }, true)).toBe("published")
  expect(appFeedbackState({ quote: "a", reviewedAt }, false)).toBe("reviewed")
  expect(appFeedbackState({ quote: null, reviewedAt }, true)).toBe("reviewed")
  expect(appFeedbackState({ quote: null, reviewedAt: null }, true)).toBe("new")
})

it("keeps the filters in the address, and reads an unknown one as All", () => {
  const query = feedbackQuery(
    { q: " phone ", state: "new", role: "student", part: "nothing" },
    false
  )

  expect(query).toEqual({
    search: "phone",
    state: "new",
    role: "student",
    part: "all",
  })
  expect(receivedFeedbackAddress(query)).toBe(
    "/feedback/received?q=phone&state=new&role=student"
  )
  expect(receivedFeedbackAddress(feedbackQuery({}, false))).toBe(
    "/feedback/received"
  )
})

it("offers Published only while quotes are on", () => {
  expect(feedbackStateFilters(false).map(({ label }) => label)).toEqual([
    "All",
    "New",
    "Reviewed",
  ])
  expect(feedbackQuery({ state: "published" }, false).state).toBe("all")
  expect(feedbackQuery({ state: "published" }, true).state).toBe("published")
})

it("cuts the first words of a long text between two words", () => {
  expect(firstWords("Two\n lines")).toBe("Two lines")

  const cut = firstWords("word ".repeat(40))

  expect(cut).toMatch(/^(word )+word…$/)
  expect(cut.length).toBeLessThanOrEqual(91)
})
