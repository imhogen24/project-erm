import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { chapterMessages, chapterProblems } from "./chapter-problems"
import type { ApprovalInForce } from "./phase-road"
import type { ServiceTrack } from "./project-routes"
import {
  allChapters,
  chaptersOf,
  numberedName,
  placedChapters,
  thesisTotals,
} from "./thesis"
import type { OpenedPhase } from "./phase-changes"
import type { Workbook } from "@/db/workbook-list"

const opened = (
  workbook: Workbook,
  state: OpenedPhase["state"]
): OpenedPhase => ({
  workbook,
  state,
})

const project = (
  track: ServiceTrack,
  phases: OpenedPhase[] = [],
  thesisOnly: Workbook[] = []
) => ({
  track,
  phases,
  approvals: thesisOnly.map((workbook): ApprovalInForce => ({
    workbook,
    result: "not_feasible",
    isThesisOnly: true,
  })),
})

const research = (
  p6: OpenedPhase["state"] | undefined,
  p7: OpenedPhase["state"] | undefined,
  thesisOnly: Workbook[] = ["04E"]
) =>
  project(
    "AC-RD",
    [
      opened("04E", "approved"),
      ...(p6 ? [opened("04F", p6)] : []),
      ...(p7 ? [opened("04G", p7)] : []),
      opened("04H", "open"),
    ],
    thesisOnly
  )

const leftOut = (of: Parameters<typeof placedChapters>[0]) =>
  placedChapters(of).flatMap(({ id, leftOut: why }) =>
    why === undefined ? [] : [[id, why]]
  )

const numbers = (of: Parameters<typeof placedChapters>[0]) =>
  Object.fromEntries(placedChapters(of).map(({ id, number }) => [id, number]))

const OFF = "Not part of this route."

describe("the chapters that are left out", () => {
  it.each([
    ["product design", project("AC-PD"), []],
    [
      "product design after a thesis-only pass of its tests",
      project("AC-PD", [opened("02F", "approved")], ["02F"]),
      [],
    ],
    ["a new process line", project("AC-PR-B"), []],
    [
      "improving a process",
      project("AC-PR-A"),
      [
        ["CH-03", OFF],
        ["CH-04", OFF],
        ["CH-05", OFF],
      ],
    ],
    ["research", project("AC-RD"), []],
    [
      "research, thesis only after P5",
      research(undefined, undefined),
      [
        ["CH-07", "P6 was skipped."],
        ["CH-08", "P7 was skipped."],
      ],
    ],
    [
      "research, thesis only after P5, with P6 put away",
      research("skipped", undefined),
      [
        ["CH-07", "P6 was skipped."],
        ["CH-08", "P7 was skipped."],
      ],
    ],
    [
      "research, thesis only after P5, P6 approved earlier and still approved",
      research("approved", "skipped"),
      [["CH-08", "P7 was skipped."]],
    ],
    [
      "research, P5 approved again as feasible, so P6 is open",
      research("open", "skipped", []),
      [],
    ],
  ])("of %s", (_, of, expected) => {
    expect(leftOut(of)).toEqual(expected)
  })
})

describe("the number of a chapter", () => {
  it.each([
    ["product design", project("AC-PD"), 1, 4, 7],
    ["a new process line", project("AC-PR-B"), 2, 5, 8],
    ["improving a process", project("AC-PR-A"), undefined, 2, 5],
    ["research, P6 and P7 skipped", research(undefined, undefined), 2, 5, 6],
  ])("of %s", (_, of, third, sixth, ninth) => {
    expect(numbers(of)).toMatchObject({
      "CH-03": third,
      "CH-06": sixth,
      "CH-09": ninth,
    })
  })

  it("is none for a front page and an appendix", () => {
    const {
      "CH-01": title,
      "CH-02": abstract,
      "CH-10": appendix,
    } = numbers(project("AC-PD"))

    expect([title, abstract, appendix]).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it("stands before the name", () => {
    const [front, , , fourth] = placedChapters(project("AC-PD"))

    expect(numberedName(front!)).toBe("Title Sheet & Sign-Off")
    expect(numberedName(fourth!)).toBe("2 Concept Synthesis & Selection")
  })
})

describe("the totals", () => {
  const withPages = (pages: (number | undefined)[]) =>
    pages.map((each) => ({ isStarted: each !== undefined, pages: each }))

  it.each([
    [[2, 2, 8, 10, 12, 10, 9, 8, 4, 18], 83],
    [[3, 5, 9, 10, 11, 9, 8, 5, 2, 16], 78],
    [[4, 6, 6, 12, 8, 8, 10, 10, 5, 3], 72],
  ])("add the pages of the sheet's sample", (pages, total) => {
    expect(thesisTotals(withPages(pages))).toEqual({
      chapters: 10,
      started: 10,
      pages: total,
    })
  })

  it("count what is started, and nothing of a chapter that is left out", () => {
    expect(
      thesisTotals([
        ...withPages([2, undefined]),
        { isStarted: true },
        { isStarted: true, pages: 9, leftOut: "P6 was skipped." },
      ])
    ).toEqual({ chapters: 3, started: 2, pages: 2 })
  })
})

describe("the lists", () => {
  it("have ten chapters each, with IDs of their own", () => {
    for (const workbook of ["02G", "03H", "04H"] as const) {
      expect(chaptersOf(workbook).map(({ toolId }) => toolId)).toEqual(
        Array.from(
          { length: 10 },
          (_, index) => `${workbook}-CH-${String(index + 1).padStart(2, "0")}`
        )
      )
    }

    expect(chaptersOf("02F")).toEqual([])
  })

  it("mark one chapter of each for the references, and the parts to come", () => {
    const marked = (mark: "R" | "L" | "F") =>
      allChapters
        .filter(({ marks }) => marks?.includes(mark))
        .map(({ toolId }) => toolId)

    expect(marked("R")).toEqual(["02G-CH-10", "03H-CH-09", "04H-CH-10"])
    expect(marked("L")).toEqual(["02G-CH-09", "03H-CH-08", "04H-CH-09"])
    expect(marked("F")).toEqual(["02G-CH-10", "03H-CH-10", "04H-CH-10"])
  })
})

describe("what is wrong with a chapter", () => {
  const picture = {
    scene: "file:00000000-0000-4000-8000-000000000001",
    image: "file:00000000-0000-4000-8000-000000000002",
  }

  const wrong = (section: JsonObject) =>
    chapterProblems({
      sections: [{ heading: "Results", text: "It works." }, section],
    }).map(({ row, column, message }) => [row, column, message])

  it.each([
    [{ text: "It works." }, "heading", "Enter a heading."],
    [{ heading: "  ", text: "It works." }, "heading", "Enter a heading."],
    [
      { heading: "Rig" },
      "text",
      "Write a text, pick approved work or add a picture.",
    ],
    [
      { heading: "Rig", text: " \n" },
      "text",
      "Write a text, pick approved work or add a picture.",
    ],
    [{ heading: "Rig", picture }, "caption", "Say what the picture shows."],
    [
      { heading: "R".repeat(201), text: "It works." },
      "heading",
      "Use at most 200 characters.",
    ],
    [
      { heading: "Rig", text: "R".repeat(20_001) },
      "text",
      "Use at most 20,000 characters.",
    ],
    [
      { heading: "Rig", picture, caption: "R".repeat(201) },
      "caption",
      "Use at most 200 characters.",
    ],
  ])("names the cell of its section", (section, column, message) => {
    expect(wrong(section)).toEqual([[1, column, message]])
  })

  it("is nothing for a text, for a picture with its caption, and at the limits", () => {
    expect(wrong({ heading: "Rig", picture, caption: "The rig" })).toEqual([])
    expect(
      wrong({ heading: "R".repeat(200), text: "R".repeat(20_000) })
    ).toEqual([])
  })

  it("is a source without its text, and a number of pages that is none", () => {
    expect(chapterProblems({ sources: [{ source: "Shigley" }, {}] })).toEqual([
      {
        field: "sources",
        row: 1,
        column: "source",
        message: chapterMessages.source,
      },
    ])

    for (const pages of [0, -2, 1.5, 201]) {
      expect(chapterProblems({ pages })).toEqual([
        { field: "pages", message: "Enter a whole number from 1 to 200." },
      ])
    }

    for (const pages of [1, 200, null]) {
      expect(chapterProblems({ pages })).toEqual([])
    }
  })
})
