import { describe, expect, it } from "vitest"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { listTools } from "@imhogen/engine/tools/registry"

import "@/lib/tools"

import { hasProblemRules } from "@/lib/live-values"
import { isOptionalScreen } from "@/lib/optional-screens"
import {
  pointsOf,
  slideProblems,
  writtenSlides,
  type Slide,
} from "@/lib/slides"
import { shownToolId, slideScreens, toolTitle } from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { slidesTool } from "@/workbooks/defence-slides"

const offered = { parts: ["a:one", "a:two"], files: [], needsPart: false }

const picture = {
  scene: "file:00000000-0000-4000-8000-000000000001",
  image: "file:00000000-0000-4000-8000-000000000002",
}

const wrong = (row: JsonObject) =>
  slideProblems({ slides: [row] }, offered).map(({ column, message }) => [
    column,
    message,
  ])

describe("what is wrong with a slide", () => {
  it("is nothing on one within its limits", () => {
    expect(
      wrong({
        heading: "h".repeat(80),
        points: Array(6).fill("p".repeat(140)).join("\n"),
        approved: "a:one",
        sources: "s".repeat(200),
        say: "w".repeat(1500),
      })
    ).toEqual([])
  })

  it.each([
    [{ points: "One" }, "heading", "Add a heading."],
    [{ heading: "h".repeat(81) }, "heading", "Use at most 80 characters."],
    [
      { heading: "A", points: Array(7).fill("p").join("\n") },
      "points",
      "Use at most 6 points.",
    ],
    [
      { heading: "A", points: "p".repeat(141) },
      "points",
      "Keep each point under 140 characters.",
    ],
    [
      { heading: "A", approved: "b:gone" },
      "approved",
      "This is no longer approved work. Remove it.",
    ],
    [{ heading: "A", approved: "a:one, a:two" }, "approved", "Pick one part."],
    [
      { heading: "A", sources: "s".repeat(201) },
      "sources",
      "Use at most 200 characters.",
    ],
    [
      { heading: "A", say: "w".repeat(1501) },
      "say",
      "Use at most 1,500 characters.",
    ],
  ])("%j is told at its field", (row, column, message) => {
    const [first] = wrong(row)

    expect(first).toEqual([column, message])
  })

  it("is a part and a picture on one slide", () => {
    expect(wrong({ heading: "A", approved: "a:one", picture })).toEqual([
      ["picture", "Pick a part or add a picture, not both."],
    ])
    expect(wrong({ heading: "A", picture })).toEqual([])
  })

  it("is a slide too many, said once of the table", () => {
    const slides = Array.from({ length: 41 }, (_, at) => ({
      heading: `S${at}`,
    }))

    expect(slideProblems({ slides }, offered)).toEqual([
      { field: "slides", message: "Use at most 40 slides." },
    ])
    expect(slideProblems({ slides: slides.slice(1) }, offered)).toEqual([])
    expect(writtenSlides({ slides })).toHaveLength(40)
  })

  it("is nothing on the page while nobody wrote in the row", () => {
    const tool = slidesTool("02G")

    expect(typedProblems(tool.id, { slides: [{}] }, tool)).toEqual([])
    expect(
      typedProblems(tool.id, { slides: [{ points: "One" }] }, tool)
    ).toMatchObject([{ column: "heading", message: "Add a heading." }])
  })
})

describe("the slides of the PDF", () => {
  it("are those with something written, each line a point", () => {
    expect(pointsOf(" One \n\n Two\r\n")).toEqual(["One", "Two"])
    expect(
      writtenSlides({
        slides: [{}, { heading: "A" }, { say: "Only words" }],
      }).map(({ heading }: Slide) => heading)
    ).toEqual(["A", ""])
  })
})

describe("the screen Defence slides", () => {
  it("is there on three routes, optional, with rules and without a code", () => {
    const registered = listTools().map(({ id }) => id)

    for (const id of slideScreens) {
      expect(registered).toContain(id)
      expect(isOptionalScreen(id)).toBe(true)
      expect(hasProblemRules(id)).toBe(true)
      expect(toolTitle({ toolId: id, name: "Defence slides" })).toBe(
        "Defence slides"
      )
      expect(shownToolId(id)).toBe("Defence slides")
    }

    expect(isOptionalScreen("02G-P7.3")).toBe(false)
    expect(isOptionalScreen("02G-CH-01")).toBe(false)
  })
})
