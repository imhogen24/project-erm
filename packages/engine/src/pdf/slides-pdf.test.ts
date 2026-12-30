import path from "node:path"

import { describe, expect, it, vi } from "vitest"

import type { TransformationDrawing } from "../fields/diagrams"
import { readPdf, type PageOfPdf } from "../testing/read-pdf"
import { samplePng } from "../testing/sample-files"

import type { Look } from "./paper"
import type { Section } from "./record-document"
import { renderSlides, type SlidePage } from "./slides-pdf"

vi.setConfig({ testTimeout: 60_000 })

const font = (name: string) =>
  path.join(import.meta.dirname, "../../../../apps/academy/fonts", name)

const look: Look = {
  fonts: {
    regular: { family: "Test", src: font("DejaVuSansCondensed.ttf") },
    bold: { family: "Test Bold", src: font("DejaVuSansCondensed-Bold.ttf") },
  },
  missingSign: "□",
  unreadable: "This drawing could not be read.",
}

const FOOT = "Peeler of Adum"

const render = async (
  slides: SlidePage[],
  { watermark, facts = [] }: { watermark?: string; facts?: string[][] } = {}
) =>
  readPdf(
    await renderSlides(
      {
        title: FOOT,
        subject: "Defence slides",
        first: {
          title: FOOT,
          facts: facts.map(([label = "", ...lines]) => ({ label, lines })),
          state: "Draft, 12 Jan 2027",
        },
        slides,
        foot: FOOT,
      },
      { ...look, watermark }
    )
  )

// One page for each, all on their side, and no text outside the margins or on another.
function expectWhole(pages: PageOfPdf[], slides: number) {
  expect(pages).toHaveLength(slides + 1)

  for (const { width, height, pieces } of pages) {
    expect(Math.round(width)).toBe(842)
    expect(Math.round(height)).toBe(595)

    for (const { isTurned, left, foot, width: long } of pieces) {
      if (!isTurned) {
        expect(left).toBeGreaterThanOrEqual(39)
        expect(left + long).toBeLessThanOrEqual(803)
        expect(foot).toBeGreaterThan(20)
        expect(foot).toBeLessThan(570)
      }
    }
  }
}

const POINT = `${"The drum peeled tubers of three sizes within its target ".repeat(3).slice(0, 136)} end`

const drawing = (width: number, height: number): Section => ({
  kind: "drawing",
  title: "",
  image: "one",
  png: samplePng(width, height),
})

const flow: TransformationDrawing = {
  kind: "transformation",
  process: "Peel cassava",
  inputs: ["Tubers"],
  outputs: ["Mash"],
  operators: ["HuS", "TS", "AEnv", "IS", "MgtS"].map((group) => ({
    group,
    entries: Array.from({ length: 60 }, (_, at) => `${group} ${at}`),
  })),
}

const table = (columns: number, rows: number, cell = "cell"): Section => ({
  kind: "table",
  title: "",
  columns: Array.from({ length: columns }, (_, index) => `Col${index}`),
  rows: Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, () => `${cell}${row}`)
  ),
  total: Array.from({ length: columns }, () => "Sum"),
})

describe("a slide", () => {
  it("is one landscape page with its number, after a first page without one", async () => {
    const pages = await render(
      [
        { heading: "One", points: ["First point"], sources: "P6.3 TST-01" },
        { heading: "Two", points: [] },
      ],
      { watermark: "SAMPLE", facts: [["Supervisor", "Dr. K. Mensah-Bonsu"]] }
    )

    expectWhole(pages, 2)
    expect(pages[0]!.text).toBe(
      "Peeler of Adum Supervisor Dr. K. Mensah-Bonsu Draft, 12 Jan 2027"
    )
    expect(pages[1]!.text).toBe(
      "One • First point P6.3 TST-01 Peeler of Adum 1"
    )
    expect(pages[2]!.text).toBe("Two Peeler of Adum 2")

    for (const { pieces } of pages) {
      expect(pieces.filter(({ isTurned }) => isTurned)).toHaveLength(1)
    }
  })

  it.each([
    ["a square", 600, 600],
    ["a wide", 1800, 300],
    ["a tall", 200, 1800],
  ])(
    "has six points of 140 characters whole beside %s picture",
    async (_name, width, height) => {
      expect(POINT).toHaveLength(140)

      const pages = await render([
        {
          heading:
            "The prototype met every target that was set for it in the first phase of work.",
          points: Array.from({ length: 6 }, () => POINT),
          section: drawing(width, height),
          sources: "P6.3 TST-01, TST-02; ".repeat(9),
        },
      ])

      expectWhole(pages, 1)
      expect(pages[1]!.pictures).toBe(1)
      expect(pages[1]!.text.split(POINT)).toHaveLength(7)
    }
  )

  it("says how much of a table it shows and keeps its total", async () => {
    const pages = await render([
      { heading: "Rows", points: ["One"], section: table(3, 90) },
      { heading: "Both", points: [], section: table(40, 90) },
      {
        heading: "All",
        points: [],
        section: table(3, 4),
        note: "1 of 3 tables",
      },
    ])

    expectWhole(pages, 3)

    const [, rows, both, all] = pages.map(({ text }) => text)
    const shown = Number(/The first (\d+) of 90 rows\./.exec(rows!)![1])

    expect(shown).toBeGreaterThan(8)
    expect(rows).toContain(`cell${shown - 1}`)
    expect(rows).not.toContain(`cell${shown}`)
    expect(rows).toContain("Sum")
    expect(both).toMatch(
      /The first \d+ of 90 rows\. The first \d+ of 40 columns\./
    )
    expect(all).toContain("1 of 3 tables")
    expect(all).not.toContain("The first")
  })

  it("draws no line of a table over another", async () => {
    const [, page] = await render([
      {
        heading: "Long cells",
        points: [POINT, POINT],
        section: table(7, 30, "Peel & rinse the tubers at 4.5 m/s, "),
      },
    ])

    const { pieces } = page!

    for (const one of pieces) {
      for (const other of pieces) {
        const isBeside =
          one.left + one.width <= other.left + 0.5 ||
          other.left + other.width <= one.left + 0.5

        expect(
          one === other || isBeside || Math.abs(one.foot - other.foot) > 8
        ).toBe(true)
      }
    }
  })

  it("prints a point that is too long whole while the page holds it, and else cuts it", async () => {
    const long = "word ".repeat(100).trim()

    const pages = await render([
      { heading: "Whole", points: [long] },
      { heading: "Cut", points: ["word ".repeat(3000)], section: table(3, 3) },
    ])

    expectWhole(pages, 2)
    expect(pages[1]!.text).toContain(long)
    expect(pages[1]!.text).not.toContain("…")
    expect(pages[2]!.text).toContain("…")
    expect(pages[2]!.text).toContain("cell2")
  })

  it("holds fields, words, lists, cards and drawings the app makes on one page too", async () => {
    const sections: Section[] = [
      {
        kind: "rows",
        title: "",
        rows: Array.from({ length: 60 }, (_, index) => ({
          label: `Label ${index}`,
          value: "A value of some length. ".repeat(12),
        })),
      },
      { kind: "text", title: "", text: "A long text. ".repeat(900) },
      { kind: "list", title: "", items: Array(80).fill("An item") },
      {
        kind: "cardTable",
        title: "Function",
        cardsTitle: "Options",
        rows: Array.from({ length: 30 }, (_, index) => ({
          heading: [{ text: `F${index}`, bold: false }],
          cards: [{ label: "A", lines: ["Drum"] }],
          notes: [{ label: "Remarks", value: "None" }],
        })),
      },
      {
        kind: "conceptGrid",
        title: "",
        rowLabel: "No.",
        nameLabel: "Function",
        remarksLabel: "Remarks",
        concepts: ["A", "B"],
        rows: [
          {
            fid: "1",
            name: "Peel",
            cells: [{ pick: "1A" }, { pick: "1B" }],
            remark: "None",
          },
        ],
      },
      {
        kind: "diagram",
        title: "",
        drawing: flow,
      },
      { kind: "drawing", title: "", image: "gone" },
    ]

    const pages = await render(
      sections.map((section) => ({ heading: "Part", points: [POINT], section }))
    )

    expectWhole(pages, sections.length)
    expect(pages[1]!.text).toMatch(/The first \d+ of 60 rows\./)
    expect(pages[2]!.text).toContain("…")
    expect(pages[4]!.text).toMatch(/The first \d+ of 30 rows\./)
    expect(pages[5]!.text).toContain("1A 1B None")
    // Scaled as a whole, so its last line is there too.
    expect(pages[6]!.text).toContain("MgtS 59")
    expect(pages[7]!.text).toContain("This drawing could not be read.")
  })

  it("has no text smaller than 14 points but tables, sources and the foot", async () => {
    const content = await renderSlides(
      {
        title: FOOT,
        subject: "",
        first: { title: FOOT, facts: [], state: "Draft" },
        slides: [
          {
            heading: "Points",
            points: Array.from({ length: 6 }, () => POINT),
            section: drawing(300, 300),
          },
        ],
        foot: FOOT,
      },
      look
    )

    const [, page] = await readPdf(content)
    const lines = page!.pieces.filter(({ text }) => POINT.includes(text.trim()))

    const feet = [...new Set(lines.map(({ foot }) => Math.round(foot)))]
      .toSorted((one, other) => other - one)
      .slice(0, 3)

    // 14 points have lines of 19.6.
    expect(feet[0]! - feet[1]!).toBeGreaterThanOrEqual(19)
  })

  it("keeps a first page with a large team on one page", async () => {
    const pages = await render([], {
      facts: [
        [
          "Team",
          ...Array.from(
            { length: 40 },
            (_, index) => `Student number ${index}, CAD & Drafting Specialist`
          ),
        ],
      ],
    })

    expectWhole(pages, 0)
    expect(pages[0]!.text).toContain("Student number 39")
  })
})
