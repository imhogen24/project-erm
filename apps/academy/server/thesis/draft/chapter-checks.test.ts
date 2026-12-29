import { describe, expect, it } from "vitest"

import type { SuggestedCells } from "@/db/ai-lists"
import type { Section } from "@/lib/chapter-problems"
import type { ApprovedRow } from "@/server/ai/approved-work/rows"

import { checkedSections } from "./chapter-checks"
import type { AiChapter } from "./chapter-schema"

const test: ApprovedRow = {
  screen: "P6.3",
  label: "TST-01",
  at: [6, 2, 0],
  part: "02F-P6.3:tests",
  toolId: "02F-P6.3",
  id: "TST-01",
  cells: [{ label: "Measured Result", value: "94.2" }],
}

type Drafted = AiChapter["sections"][number]

const drafted = (change: Partial<Drafted> = {}): Drafted => ({
  heading: "Peeling",
  paragraphs: [{ text: "It peeled 94.2%.", sources: ["R1"] }],
  parts: [],
  ...change,
})

const section = (
  heading: string,
  text = "",
  picks: string[] = []
): Section => ({
  heading,
  text,
  picks,
  caption: "",
})

const check = (
  sections: Drafted[],
  against: Partial<Parameters<typeof checkedSections>[1]> = {}
) =>
  checkedSections(
    { sections },
    {
      rowByKey: new Map([["R1", test]]),
      offered: new Set(["a:one", "a:two"]),
      sections: [],
      earlier: [],
      ...against,
    }
  )

const TEXT = "It peeled 94.2%. (P6.3 TST-01)"

const earlier = (
  state: "pending" | "rejected" | "accepted",
  cells: SuggestedCells = { heading: "Peeling", text: TEXT }
) => ({ earlier: [{ state, cells }] })

describe("a drafted section", () => {
  it("is kept with its text, its picks and its sources as they were", () => {
    expect(check([drafted({ parts: ["a:two", "b:no", "a:two"] })])).toEqual([
      {
        tableKey: "sections",
        rowId: null,
        cells: { heading: "Peeling", text: TEXT, approved: "a:two" },
        held: { heading: "", text: "", approved: "" },
        quote: "P6.3 TST-01",
        sources: [
          {
            name: "P6.3 TST-01",
            toolId: "02F-P6.3",
            part: "02F-P6.3:tests",
            cells: test.cells,
          },
        ],
      },
    ])
  })

  it.each<[string, Partial<Drafted>, number]>([
    ["with a number of a source in its heading", { heading: "94.2%" }, 1],
    ["with a number of no source in its heading", { heading: "95%" }, 0],
    ["with an ID of no source in its heading", { heading: "On DS-099" }, 0],
    ["without a heading", { heading: "  " }, 0],
    ["with a heading of 150 characters", { heading: "a".repeat(150) }, 1],
    ["with one of 151", { heading: "a".repeat(151) }, 0],
    ["without paragraphs", { paragraphs: [] }, 0],
    [
      "without a paragraph that is left",
      { paragraphs: [{ text: "It peeled 95%.", sources: ["R1"] }] },
      0,
    ],
    // " (P6.3 TST-01)" is 14 characters.
    [
      "with 6,000 characters, sources included",
      { paragraphs: [{ text: "a".repeat(5986), sources: ["R1"] }] },
      1,
    ],
    [
      "with 6,001",
      { paragraphs: [{ text: "a".repeat(5987), sources: ["R1"] }] },
      0,
    ],
  ])("%s", (_name, change, left) => {
    expect(check([drafted(change)])).toHaveLength(left)
  })

  it("keeps the first 8 paragraphs and the first 10 parts", () => {
    const codes = Array.from({ length: 12 }, (_, index) => `a:p${index}`)

    const [kept] = check(
      [
        drafted({
          paragraphs: Array.from({ length: 9 }, (_, index) => ({
            text: `Paragraph ${"i".repeat(index + 1)}.`,
            sources: ["R1"],
          })),
          parts: codes,
        }),
      ],
      { offered: new Set(codes) }
    )

    expect(kept!.cells.text!.split("\n\n")).toHaveLength(8)
    expect(kept!.cells.approved!.split(",")).toHaveLength(10)
  })

  it("is one of the first 8", () => {
    const headings = [..."abcdefghij"]

    expect(
      check(headings.map((heading) => drafted({ heading }))).map(
        ({ cells }) => cells.heading
      )
    ).toEqual(headings.slice(0, 8))
  })
})

describe("against what the chapter has", () => {
  it("drops the heading of a section with text, whatever its capitals", () => {
    expect(
      check([drafted({ heading: "PEELING  drum" })], {
        sections: [section("Peeling drum", "Ours.")],
      })
    ).toEqual([])
  })

  it("fills a section that has no text, under its own heading", () => {
    expect(
      check([drafted({ heading: "peeling" })], {
        sections: [section("Peeling", "", ["a:one"])],
      })
    ).toMatchObject([
      {
        rowId: "Peeling",
        cells: { heading: "Peeling", text: TEXT },
        held: { heading: "Peeling", text: "", approved: "a:one" },
      },
    ])
  })

  it.each<[string, Parameters<typeof earlier>, number]>([
    ["one that waits", ["pending", { heading: "PEELING", text: "Other" }], 0],
    ["one that was rejected", ["rejected"], 0],
    [
      "a rejected one with another text",
      ["rejected", { heading: "Peeling", text: "Other" }],
      1,
    ],
    ["an accepted one that was removed since", ["accepted"], 1],
  ])("beside %s", (_name, one, left) => {
    expect(check([drafted()], earlier(...one))).toHaveLength(left)
  })

  it("keeps the first of two with one heading", () => {
    expect(check([drafted(), drafted({ heading: "peeling" })])).toHaveLength(1)
  })
})
