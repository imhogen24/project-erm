import { deflateSync } from "node:zlib"

import { describe, expect, it } from "vitest"

import { readPdf } from "../testing/read-pdf"

import { isDrawable } from "./picture-check"
import type { Section } from "./record-document"
import { renderRecord, type Content } from "./record-pdf"

const crc = (bytes: Buffer) => {
  let value = 0xffffffff

  for (const byte of bytes) {
    value ^= byte

    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
    }
  }

  return (value ^ 0xffffffff) >>> 0
}

function chunk(type: string, content: Buffer) {
  const named = Buffer.concat([Buffer.from(type, "latin1"), content])
  const size = Buffer.alloc(4)
  const check = Buffer.alloc(4)

  size.writeUInt32BE(content.length)
  check.writeUInt32BE(crc(named))

  return Buffer.concat([size, named, check])
}

// A black picture of this size. `lines` leaves it cut short.
function png(width: number, height: number, lines = height) {
  const header = Buffer.alloc(13)

  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2], 8)

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.alloc(lines * (1 + width * 3)))),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

const contentOf = (...sections: Section[]): Content => ({
  title: "D1.1 Brief",
  subject: "Boiler",
  line: "Boiler · Draft",
  facts: [{ label: "Request ID", value: "T1-1" }],
  sections,
})

const numbered = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => `w${from + index}`).join(" ")

const wordsIn = (text: string) => new Set(text.match(/\bw\d+\b/g))

describe("a PDF as the ERM asks for it", () => {
  it("stands, and has no watermark and no other foot than the title", async () => {
    const [page] = await readPdf(
      await renderRecord(contentOf({ kind: "text", title: "Note", text: "Hi" }))
    )

    expect(page!.width).toBeLessThan(page!.height)
    expect(page!.pieces.filter(({ isTurned }) => isTurned)).toEqual([])
    expect(page!.text).toBe(
      "D1.1 Brief Boiler · Draft Request ID T1-1 Note Hi D1.1 Brief Page 1 of 1"
    )
  })

  it("shows a drawing that cannot be read as an empty one", async () => {
    const [page] = await readPdf(
      await renderRecord(
        contentOf({ kind: "drawing", title: "Sketch", image: "gone" })
      )
    )

    expect(page!.text).toContain("Sketch — D1.1")
  })
})

describe("a heading at the foot of a page", () => {
  const next: [string, Section][] = [
    [
      "rows",
      {
        kind: "rows",
        title: "Reference documents",
        rows: [{ label: "Guide", value: "P3a.1" }],
      },
    ],
    [
      "a table",
      {
        kind: "table",
        title: "Reference documents",
        columns: ["Guide"],
        rows: [["P3a.1"]],
      },
    ],
  ]

  it.each(next)(
    "is never alone there, before %s",
    async (_, section) => {
      // One more line each time, so some heading falls on every place of a page.
      for (let lines = 36; lines < 60; lines += 1) {
        const pages = await readPdf(
          await renderRecord(
            contentOf(
              {
                kind: "text",
                title: "First",
                text: Array.from({ length: lines }, () => "a line").join("\n"),
              },
              section
            )
          )
        )

        const page = pages.find(({ text }) => text.includes("Reference"))

        expect(page!.text, `${lines} lines`).toContain(
          "Reference documents Guide P3a.1"
        )
      }
    },
    60_000
  )
})

describe("a row and the pages", () => {
  const rowsOf = (...rows: string[][]): Section => ({
    kind: "table",
    title: "Rows",
    columns: ["ID", "Text", "Other"],
    rows,
  })

  it("goes on over the next page when it is taller than one, losing nothing", async () => {
    const pages = await readPdf(
      await renderRecord(
        contentOf(
          rowsOf(["R1", numbered(0, 3000), "x"], ["R2", "after it", "y"])
        )
      )
    )

    expect(pages.length).toBeGreaterThan(1)

    const text = pages.map((page) => page.text).join(" ")

    expect(wordsIn(text).size).toBe(3000)
    expect(text).toContain("after it")

    for (const { pieces } of pages) {
      expect(Math.min(...pieces.map(({ foot }) => foot))).toBeGreaterThan(20)
    }
  })

  it("does so for a single long answer too", async () => {
    const pages = await readPdf(
      await renderRecord(
        contentOf({
          kind: "rows",
          title: "Details",
          rows: [{ label: "Answer", value: numbered(0, 3000) }],
        })
      )
    )

    expect(wordsIn(pages.map((page) => page.text).join(" ")).size).toBe(3000)
  })

  it("stays on one page when it fits on one", async () => {
    const rows = Array.from({ length: 12 }, (_, index) => [
      `R${index}`,
      numbered(index * 1000, index * 1000 + 150),
      "x",
    ])

    const pages = await readPdf(await renderRecord(contentOf(rowsOf(...rows))))

    expect(pages.length).toBeGreaterThan(1)

    for (const [index] of rows.entries()) {
      const holding = pages.filter(({ text }) =>
        [...wordsIn(text)].some(
          (word) => Math.floor(Number(word.slice(1)) / 1000) === index
        )
      )

      expect(holding).toHaveLength(1)
    }
  })
})

describe("what an app may ask for", () => {
  const look = { watermark: "FREE COPY", landscape: true }

  it("turns the page and writes across every one, over a full picture too", async () => {
    const pages = await readPdf(
      await renderRecord(
        contentOf(
          { kind: "text", title: "Long", text: numbered(0, 4000) },
          { kind: "drawing", title: "Dark", image: "a", png: png(400, 900) }
        ),
        look
      )
    )

    expect(pages.length).toBeGreaterThan(2)
    expect(pages.at(-1)!.pictures).toBe(1)

    for (const { width, height, pieces } of pages) {
      expect(width).toBeGreaterThan(height)

      const marks = pieces.filter(({ isTurned }) => isTurned)

      expect(marks.map(({ text }) => text).join(" ")).toBe("FREE COPY")
    }
  })

  it("says so when a drawing is there but cannot be read, and is still made", async () => {
    const [page] = await readPdf(
      await renderRecord(
        contentOf(
          { kind: "drawing", title: "Missing", image: "a" },
          // Cut short, and no picture at all.
          { kind: "drawing", title: "Short", image: "b", png: png(20, 20, 3) },
          {
            kind: "drawing",
            title: "Other",
            image: "c",
            png: Buffer.from("<html>"),
          },
          { kind: "drawing", title: "Empty" }
        ),
        { unreadable: "Not readable." }
      )
    )

    expect(page!.text).toContain(
      "Missing Not readable. Short Not readable. Other Not readable. Empty —"
    )
    expect(page!.pictures).toBe(0)
  })
})

describe("whether a picture can be drawn", () => {
  it("asks for the whole file, unchanged", () => {
    const whole = png(30, 10)
    const changed = Buffer.from(whole)

    changed[50]! ^= 0xff

    expect(isDrawable(whole)).toBe(true)
    expect(isDrawable(whole.subarray(0, -20))).toBe(false)
    expect(isDrawable(changed)).toBe(false)
    expect(isDrawable(png(30, 10, 9))).toBe(false)
    expect(isDrawable(Buffer.alloc(0))).toBe(false)
  })
})
