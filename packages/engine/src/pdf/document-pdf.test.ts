import path from "node:path"

import { PDFDocument } from "pdf-lib"
import { describe, expect, it, vi } from "vitest"

import { readPdf, type PageOfPdf } from "../testing/read-pdf"
import {
  A3_LANDSCAPE,
  A4,
  lockedPdf,
  repeatingPdf,
  samplePdf,
  samplePng,
  sharedResourcesPdf,
  sharingPdf,
} from "../testing/sample-files"

import {
  renderDocument,
  type Block,
  type DocumentContent,
  type FileAfter,
} from "./document-pdf"
import type { Look } from "./paper"
import type { Section } from "./record-document"

// A document is laid out several times.
vi.setConfig({ testTimeout: 60_000 })

const font = (name: string) =>
  path.join(import.meta.dirname, "../../../../apps/academy/fonts", name)

const look: Look = {
  fonts: {
    regular: { family: "Test", src: font("DejaVuSansCondensed.ttf") },
    bold: { family: "Test Bold", src: font("DejaVuSansCondensed-Bold.ttf") },
  },
  watermark: "SAMPLE",
  unreadable: "This drawing could not be read.",
}

const FOOT = "Peeler · Downloaded 12 Jan 2027, 14:05"

const one = (...blocks: Block[]): DocumentContent => ({
  title: "Peeler",
  subject: "Peeler",
  parts: [{ heading: "1 Results", blocks }],
  foot: FOOT,
})

const text = (words: string): Block => ({ kind: "text", text: words })

const table = (
  columns: number,
  rows: number,
  { cell = "cell" } = {}
): Section => ({
  kind: "table",
  title: "",
  columns: Array.from({ length: columns }, (_, index) => `Col${index}`),
  rows: Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_none, column) =>
      column === 0 ? `R${row}` : cell
    )
  ),
})

const drawing = (width: number, height: number): Section => ({
  kind: "drawing",
  title: "",
  image: "one",
  png: samplePng(width, height),
})

const filler = (words: number) =>
  Array.from({ length: words }, (_, index) => `w${index}`).join(" ")

const wide = { kind: "table", landscape: true } as const

async function pagesOf(
  content: DocumentContent,
  files: FileAfter[] = [],
  shown: Look = look
) {
  return readPdf(await renderDocument(content, shown, files))
}

const isMarked = ({ pieces }: PageOfPdf) =>
  pieces.some(({ isTurned, text: words }) => isTurned && words === "SAMPLE")

const withText = (pages: PageOfPdf[], words: string) =>
  pages.findIndex((page) => page.text.includes(words)) + 1

const isLandscape = ({ width, height }: PageOfPdf) => width > height

// Nothing runs off a page.
function expectInside(pages: PageOfPdf[]) {
  for (const { width, pieces } of pages) {
    for (const piece of pieces.filter(({ isTurned }) => !isTurned)) {
      expect(piece.left, piece.text).toBeGreaterThanOrEqual(0)
      expect(piece.left + piece.width, piece.text).toBeLessThanOrEqual(width)
      expect(piece.foot, piece.text).toBeGreaterThanOrEqual(0)
    }
  }
}

describe("a document of several parts", () => {
  const whole: DocumentContent = {
    title: "Peeler",
    subject: "Peeler",
    titleSheet: {
      title: "Peeler",
      facts: [{ label: "Team", lines: ["Ama", "Kofi"] }],
      state: "Draft, 12 Jan 2027",
      pictures: [{ kind: "drawing", title: "", image: "one" }],
    },
    contents: "Contents",
    parts: [
      { heading: "Abstract", blocks: [text("Short.")] },
      {
        heading: "1 Purpose",
        blocks: [
          { kind: "heading", text: "1.1 Needs" },
          text(filler(1200)),
          { ...wide, caption: "Table 1.1 Wide", sections: [table(9, 60)] },
          { kind: "heading", text: "1.2 Limits" },
          text("After it."),
        ],
      },
      { heading: "2 Ideas", blocks: [{ kind: "heading", text: "2.1 First" }] },
    ],
    foot: FOOT,
  }

  it("has the page of every heading in its contents, also after a wide table", async () => {
    const pages = await pagesOf(whole)
    const contents = pages[1]!.text
    const chapters = pages.slice(2)

    for (const heading of [
      "Abstract",
      "1 Purpose",
      "1.1 Needs",
      "1.2 Limits",
      "2 Ideas",
      "2.1 First",
    ]) {
      const page = 2 + withText(chapters, heading)

      expect(contents).toContain(`${heading} ${page}`)
    }
  })

  it("has the foot on every page but the title sheet, and the watermark on all", async () => {
    const pages = await pagesOf(whole)

    expect(pages.every(isMarked)).toBe(true)
    expect(pages[0]!.text).not.toContain("Page")
    expect(pages[0]!.text).toContain("Draft, 12 Jan 2027")
    expect(pages[0]!.text).toContain("This drawing could not be read.")

    for (const [index, page] of pages.entries()) {
      if (index > 0) {
        expect(page.text).toContain(FOOT)
        expect(page.text).toContain(`Page ${index + 1} of ${pages.length}`)
      }
    }

    expect(
      (await pagesOf(whole, [], { ...look, watermark: undefined })).some(
        isMarked
      )
    ).toBe(false)
  })

  it("turns only the pages of a wide table, and repeats its head on each", async () => {
    const pages = await pagesOf(whole)
    const turned = pages.filter(isLandscape)

    expect(turned.length).toBeGreaterThan(1)
    expect(turned.every((page) => page.text.includes("Col0 Col1"))).toBe(true)
    expect(turned[0]!.text).toContain("Table 1.1 Wide")
    expect(isLandscape(pages[withText(pages, "After it.") - 1]!)).toBe(false)
    expect(turned.map((page) => page.text).join(" ")).toContain("R59")
  })

  it("fits a picture, a long title and eight people on one title sheet", async () => {
    const pages = await pagesOf({
      ...whole,
      titleSheet: {
        title: "Automated ".repeat(15).trim(),
        facts: [
          {
            label: "Team",
            lines: Array.from({ length: 7 }, (_, at) => `Person ${at}, Design`),
          },
        ],
        state: "Draft, 12 Jan 2027",
        pictures: [
          {
            kind: "drawing",
            title: "",
            image: "a",
            png: samplePng(9, 6),
          },
        ],
      },
    })

    expect(pages[0]!.pictures).toBe(1)
    expect(pages[1]!.text).toContain("Contents")
    expectInside(pages)
  })
})

describe("two pictures on a title sheet", () => {
  const picture = (width: number, height: number, under?: string) => ({
    kind: "drawing" as const,
    title: "",
    image: "a",
    png: samplePng(width, height),
    ...(under && { under }),
  })

  const sheetOf = async (
    pictures: NonNullable<DocumentContent["titleSheet"]>["pictures"]
  ) =>
    pagesOf({
      ...one(text("After it.")),
      titleSheet: { title: "Peeler", facts: [], state: "Draft", pictures },
    })

  const lineOf = ({ pieces }: PageOfPdf, words: string) =>
    pieces.find((piece) => piece.text === words)!

  it.each([
    ["a wide and a tall one", [12, 5], [5, 12]],
    ["a strip and a square one", [60, 5], [9, 9]],
    ["two very tall ones", [2, 30], [3, 30]],
  ] satisfies [string, [number, number], [number, number]][])(
    "stand side by side, %s, as tall as each other",
    async (_, left, right) => {
      const pages = await sheetOf([
        picture(...left, "Product"),
        picture(...right, "Prototype as built"),
      ])

      expect(pages).toHaveLength(2)
      expect(pages[0]!.pictures).toBe(2)

      const first = lineOf(pages[0]!, "Product")
      const second = lineOf(pages[0]!, "Prototype as built")

      // Each line is right under its picture, and both pictures start level.
      expect(first.foot).toBeCloseTo(second.foot, 0)
      expect(first.left + first.width).toBeLessThan(second.left)
      expectInside(pages)
    }
  )

  it("say so where one of them cannot be read", async () => {
    const pages = await sheetOf([
      { ...picture(9, 6, "Product"), png: undefined },
      picture(9, 6, "Prototype as built"),
    ])

    expect(pages[0]!.pictures).toBe(1)
    expect(pages[0]!.text).toContain("This drawing could not be read.")
    expect(pages[0]!.text).toContain("Prototype as built")
  })

  it("leave one alone with no line, as it was", async () => {
    const pages = await sheetOf([picture(9, 6)])

    expect(pages[0]!.pictures).toBe(1)
    expect(pages[0]!.text).toBe("Peeler Draft")
  })
})

describe("what a part holds", () => {
  it("keeps every word of a long text, with a blank line as a new paragraph", async () => {
    const pages = await pagesOf(one(text(`${filler(3500)}\n\nlast one`)))
    const all = pages.map((page) => page.text).join(" ")

    expect(pages.length).toBeGreaterThan(3)
    expect(new Set(all.match(/\bw\d+\b/g)).size).toBe(3500)
    expect(all).toContain("last one")
    expectInside(pages)
  })

  it("prints tags as they were typed, and every sign", async () => {
    const signs = "≥ ≤ Δ Ω σ → ɛ ɔ ₵ × ° ± ² ³ µ"
    const [page] = await pagesOf(one(text(`<b>bold</b> ${signs}`)))

    expect(page!.text).toContain(`<b>bold</b> ${signs}`)
  })

  // Every place on the page that what follows can start at.
  it("never leaves a heading or a caption alone at the foot of a page", async () => {
    for (let lines = 40; lines < 52; lines += 1) {
      const pages = await pagesOf(
        one(
          text(Array.from({ length: lines }, () => "line").join("\n")),
          { kind: "heading", text: "1.1 Table" },
          { kind: "table", caption: "Table 1.1 Rows", sections: [table(3, 3)] }
        )
      )

      const at = withText(pages, "R0")

      expect(withText(pages, "1.1 Table"), `${lines} lines`).toBe(at)
      expect(withText(pages, "Table 1.1 Rows"), `${lines} lines`).toBe(at)
    }
  })

  // A text goes on with two lines or more on each page, so with less room it moves whole.
  it("never leaves a heading alone above a text that moves to the next page", async () => {
    for (let lines = 40; lines < 52; lines += 1) {
      for (const words of [6, 60, 120]) {
        const pages = await pagesOf(
          one(
            text(Array.from({ length: lines }, () => "line").join("\n")),
            { kind: "heading", text: "1.1 Purpose" },
            text(filler(words))
          )
        )

        expect(
          withText(pages, "1.1 Purpose"),
          `${lines} lines, ${words} words`
        ).toBe(withText(pages, "w0"))
      }
    }
  })

  it("keeps a figure and the caption under it on one page", async () => {
    for (const words of [0, 300, 500, 700]) {
      const pages = await pagesOf(
        one(
          text(filler(words)),
          { kind: "heading", text: "1.1 Figure" },
          {
            kind: "figure",
            caption: "Figure 1.1 A tall one",
            sections: [drawing(200, 900)],
          }
        )
      )

      const page = pages.find(({ pictures }) => pictures > 0)!

      expect(page.text, `${words} words`).toContain("Figure 1.1 A tall one")
      expect(page.text, `${words} words`).toContain("1.1 Figure")
    }
  })

  it("lets a row that does not fit under its head go on over the next page", async () => {
    // From well under a page to well over one, so also just as tall as one.
    for (const words of [500, 620, 660, 700, 740, 780, 900]) {
      const pages = await pagesOf(
        one({ kind: "table", sections: [table(2, 1, { cell: filler(words) })] })
      )

      const all = pages.map((page) => page.text).join(" ")

      expect(new Set(all.match(/\bw\d+\b/g)).size).toBe(words)
      expect(pages.length).toBeLessThan(5)
    }
  })

  it("says that a drawing cannot be read, and makes the rest", async () => {
    const [page] = await pagesOf(
      one(
        {
          kind: "figure",
          caption: "Figure 1.1 Gone",
          sections: [
            {
              kind: "drawing",
              title: "",
              image: "one",
              png: Buffer.from("no"),
            },
          ],
        },
        text("The rest.")
      )
    )

    expect(page!.text).toContain(
      "This drawing could not be read. Figure 1.1 Gone The rest."
    )
  })

  // Every place on the page that a source can start at, for one of a line and of many.
  it("keeps a source whole beside its number, and loses no word of it", async () => {
    for (let lines = 36; lines < 52; lines += 1) {
      for (const words of [8, 90, 140]) {
        const items = Array.from({ length: 6 }, (_, item) =>
          Array.from({ length: words }, (_word, at) => `s${item}w${at}`).join(
            " "
          )
        )

        const pages = await pagesOf(
          one(text(Array.from({ length: lines }, () => "line").join("\n")), {
            kind: "numbered",
            items,
          })
        )

        const where = `${lines} lines, ${words} words`

        expectInside(pages)

        for (const [item, source] of items.entries()) {
          const page = pages[withText(pages, `[${item + 1}]`) - 1]!

          const number = page.pieces.find(
            (piece) => piece.text === `[${item + 1}]`
          )!

          const first = page.pieces.find((piece) =>
            piece.text.startsWith(`s${item}w0 `)
          )

          expect(first?.foot, where).toBeCloseTo(number.foot, 0)
          expect(page.text, where).toContain(source)
        }
      }
    }
  })

  it("lets a source taller than a page go on over the next, with every word", async () => {
    for (const lines of [0, 30]) {
      const pages = await pagesOf(
        one(text(Array.from({ length: lines }, () => "line").join("\n")), {
          kind: "numbered",
          items: ["Short.", filler(2500), "Last."],
        })
      )

      const all = pages.map((page) => page.text).join(" ")

      expect(new Set(all.match(/\bw\d+\b/g)).size).toBe(2500)
      expect(all).toContain("[3] Last.")
      expect(withText(pages, "[2]")).toBe(withText(pages, "w0"))
      expectInside(pages)
    }
  })

  it("numbers a list of sources", async () => {
    const [page] = await pagesOf(
      one({ kind: "numbered", items: ["ISO 12100", "A book"] })
    )

    expect(page!.text).toContain("[1] ISO 12100 [2] A book")
  })
})

describe("the foot", () => {
  it("breaks a title without a space, so it stays beside the page number", async () => {
    const title = "Peeler".repeat(25)

    const pages = await pagesOf(
      { ...one(text("Hi")), foot: `${title} · Downloaded` },
      [
        {
          name: "a.pdf",
          read: () => samplePdf([{ text: "Stands" }]),
          missing: "",
        },
      ]
    )

    expect(pages).toHaveLength(3)
    expectInside(pages)

    for (const { pieces, text: all } of pages) {
      const number = pieces.find((piece) => piece.text.startsWith("Page "))!
      const words = pieces.filter((piece) => piece.text.includes("Peeler"))

      expect(all.replaceAll(" ", "")).toContain(title)

      for (const piece of words) {
        expect(piece.left + piece.width).toBeLessThan(number.left)
      }
    }
  })
})

describe("the files after a document", () => {
  const missing = "This file could not be attached."

  const attached = (name: string, bytes?: Buffer): FileAfter => ({
    name,
    line: "From P6 CAD",
    read: bytes && (() => Promise.resolve(bytes)),
    missing,
  })

  it("keeps the size and direction of their pages, with the watermark and the number", async () => {
    const pages = await pagesOf(one(text("Hi")), [
      attached("part.pdf", await samplePdf([{ text: "Stands" }])),
      attached(
        "assembly.pdf",
        await samplePdf([
          { text: "Lies", size: A3_LANDSCAPE },
          { text: "Turned", size: A4, turn: 90 },
          { text: "Half", size: A4, turn: 180 },
          { text: "Back", size: A4, turn: 270 },
        ])
      ),
    ])

    expect(pages).toHaveLength(8)
    expect(pages.every(isMarked)).toBe(true)

    for (const [index, page] of pages.entries()) {
      expect(page.pieces.map((piece) => piece.text).join(" ")).toContain(
        `Page ${index + 1} of 8`
      )
    }

    expect(pages[1]!.text).toContain("part.pdf From P6 CAD")
    expect(pages[2]!.text).toContain("Stands")
    expect(pages[2]!.width).toBeCloseTo(A4[0], 0)
    expect(pages[4]!.text).toContain("Lies")
    expect(pages[4]!.width).toBeCloseTo(A3_LANDSCAPE[0], 0)
    expect(pages[4]!.height).toBeCloseTo(A3_LANDSCAPE[1], 0)

    // As a reader shows it: on its side, its words running down.
    const turned = pages[5]!
    const words = turned.pieces.find((piece) => piece.text === "Turned")!

    expect(turned.width).toBeCloseTo(A4[1], 0)
    expect(words.isTurned).toBe(true)

    for (const { width, height, pieces } of pages) {
      for (const piece of pieces.filter((each) => each.text !== "SAMPLE")) {
        expect(piece.left).toBeGreaterThan(0)
        expect(piece.left).toBeLessThan(width)
        expect(piece.foot).toBeGreaterThan(0)
        expect(piece.foot).toBeLessThan(height)
      }
    }
  })

  it("leaves their links and scripts behind", async () => {
    const bytes = await samplePdf([{ text: "Stands" }])

    expect(bytes.toString("latin1")).toContain("elsewhere.example")

    const made = await PDFDocument.load(
      await renderDocument(one(text("Hi")), look, [attached("a.pdf", bytes)])
    )

    const all = Buffer.from(
      await made.save({ useObjectStreams: false })
    ).toString("latin1")

    expect(all).not.toContain("elsewhere.example")
    expect(all).not.toContain("JavaScript")
    expect(all).not.toContain("/Link")
  })

  it("has a picture that all their pages share once", async () => {
    const bytes = await sharingPdf(100, "picture", 500_000)

    const made = await renderDocument(one(text("Hi")), look, [
      attached("pack.pdf", bytes),
    ])

    expect(await readPdf(made)).toHaveLength(102)
    expect(made.length).toBeLessThan(bytes.length + 300_000)
  })

  it("has what all their pages draw with once", async () => {
    const bytes = await sharedResourcesPdf(300, 300_000)

    const made = await renderDocument(one(text("Hi")), look, [
      attached("pack.pdf", bytes),
    ])

    expect((await PDFDocument.load(made)).getPageCount()).toBe(302)
    expect(made.length).toBeLessThan(3_000_000)
  })

  it("names one whose pages would take far more room than the file", async () => {
    vi.spyOn(console, "error").mockReturnValue()

    const pages = await pagesOf(one(text("Hi")), [
      attached("small.pdf", await sharingPdf(60, "contents", 1024 * 1024)),
    ])

    expect(pages).toHaveLength(2)
    expect(pages[1]!.text).toContain(missing)
    expect(pages[1]!.text).toContain("Page 2 of 2")
    expect(pages.every(isMarked)).toBe(true)
  })

  it("attaches twenty files in order in one download", async () => {
    const good = await samplePdf([{ text: "Stands" }])

    const pages = await pagesOf(
      one(text("Hi")),
      Array.from({ length: 20 }, (_, at) => attached(`good-${at}.pdf`, good))
    )

    expect(pages).toHaveLength(41)

    for (let at = 0; at < 20; at += 1) {
      expect(pages[2 * at + 1]!.text).not.toContain(missing)
      expect(pages[2 * at + 2]!.text).toContain("Stands")
    }
  })

  it("attaches one with packed pages and packed objects, as most are", async () => {
    const plain = await PDFDocument.load(await samplePdf([{ text: "Stands" }]))
    const bytes = Buffer.from(await plain.save({ useObjectStreams: true }))
    const all = bytes.toString("latin1")

    expect(all).toContain("/ObjStm")
    expect(all).toContain("/FlateDecode")
    expect(all).not.toContain("/Page ")

    const pages = await pagesOf(one(text("Hi")), [
      attached("packed.pdf", bytes),
      attached(
        "repeats.pdf",
        await repeatingPdf({ pages: 20, times: 3, size: 64 * 1024 })
      ),
    ])

    expect(pages).toHaveLength(24)
    expect(pages[2]!.text).toContain("Stands")
    expect(pages[1]!.text).not.toContain(missing)
    expect(pages[3]!.text).not.toContain(missing)
  })

  it("names one that is damaged, locked or missing on a page of its own", async () => {
    vi.spyOn(console, "error").mockReturnValue()

    const whole = await samplePdf([{ text: "Stands" }])

    const pages = await pagesOf(one(text("Hi")), [
      attached("damaged.pdf", Buffer.from("%PDF-1.7 and no more")),
      attached("cut.pdf", whole.subarray(0, 400)),
      attached("locked.pdf", await lockedPdf()),
      attached("large.pdf"),
      attached("good.pdf", whole),
    ])

    expect(pages).toHaveLength(7)

    for (const [index, name] of [
      "damaged",
      "cut",
      "locked",
      "large",
    ].entries()) {
      expect(pages[index + 1]!.text).toContain(`${name}.pdf`)
      expect(pages[index + 1]!.text).toContain(missing)
      expect(pages[index + 1]!.text).toContain(`Page ${index + 2} of 7`)
    }

    expect(pages[5]!.text).not.toContain(missing)
    expect(pages[6]!.text).toContain("Stands")
  })
})
