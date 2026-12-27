import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import { defineApp } from "../app/app-definition"
import type { JsonObject } from "../db/schema"
import { computedCells } from "../fields/computed-columns"
import { withLive } from "../fields/with-live"
import { missingFrom, readPdf } from "../testing/read-pdf"
import { testApp } from "../testing/test-app"
import { defineTool, type ToolInput } from "../tools/define-tool"

import type { Look } from "./paper"
import { sectionsOf, widestTable, type Section } from "./record-document"
import { renderRecord } from "./record-pdf"

defineApp(testApp)

const font = (name: string) =>
  fileURLToPath(
    new URL(`../../../../apps/academy/fonts/${name}`, import.meta.url)
  )

// Academy's own, which has the signs that Helvetica has not.
const fonts: NonNullable<Look["fonts"]> = {
  regular: {
    family: "DejaVu Sans Condensed",
    src: font("DejaVuSansCondensed.ttf"),
  },
  bold: {
    family: "DejaVu Sans Condensed Bold",
    src: font("DejaVuSansCondensed-Bold.ttf"),
  },
}

const tool = (own: JsonObject) =>
  defineTool({
    id: "F1",
    name: "Test",
    workbook: "book1",
    fields: [
      {
        key: "rows",
        label: "Costs",
        type: "table",
        columns: [
          { key: "name", label: "Name", type: "text" },
          { key: "count", label: "Count", type: "number" },
          { key: "price", label: "Price", type: "currency" },
          {
            key: "total",
            label: "Total",
            type: "currency",
            systemFilled: true,
            computed: { times: "count", by: "price", currency: "GHS" },
          },
        ],
      },
      // SAFETY: defineTool checks it, and refuses a wrong one.
      {
        key: "chart",
        label: "The chart",
        type: "diagram",
        kind: "chart",
        from: { rows: "rows" },
        name: { column: "name" },
        series: [{ column: "count", as: "bars" }],
        ...own,
      } as ToolInput["fields"][number],
    ],
  })

function sections(own: JsonObject, values: JsonObject) {
  const { fields } = tool(own)

  return sectionsOf(tool(own), withLive(values, computedCells(fields, values)))
}

const pagesOf = async (content: Section[], look: Look = {}) =>
  readPdf(
    await renderRecord(
      {
        title: "Charts",
        subject: "Charts",
        line: "Charts",
        facts: [],
        sections: content,
      },
      { fonts, ...look }
    )
  )

const signs = {
  unit: "°C",
  limit: { name: "≤ Cap ₵", number: 25, side: "atMost" },
}

const five = {
  rows: [16, 21, 35.5, 14, 2500].map((count, index) => ({
    name: `Dry ≤ ${index + 1}°`,
    count,
  })),
}

describe("a chart in the PDF", () => {
  it.each([false, true])(
    "is real text, with its signs, on its side: %s",
    async (landscape) => {
      const [page] = await pagesOf(sections(signs, five), { landscape })
      const { text, pieces, pictures, width } = page!

      for (const words of [
        "The chart",
        "°C",
        "≤ Cap ₵ 25",
        "Over ≤ Cap ₵",
        "Dry ≤ 1°",
        "Dry ≤ 5°",
        "35.5",
        "2,500",
        "1,500",
      ]) {
        expect(text).toContain(words)
      }

      expect(missingFrom(fonts.regular, "≤°₵…—")).toEqual([])
      expect(pictures).toBe(0)
      expect(page!.width > page!.height).toBe(landscape)

      for (const piece of pieces) {
        expect(piece.left).toBeGreaterThan(38)
        expect(piece.left + piece.width).toBeLessThan(width - 38)
      }
    }
  )

  it("stands under its table and adds no column", () => {
    const made = sections({}, five)

    expect(made.map(({ title }) => title)).toEqual(["Costs", "The chart"])
    expect(widestTable(made)).toBe(4)
  })

  it("draws a worked-out amount", async () => {
    const [page] = await pagesOf(
      sections(
        { series: [{ column: "total", as: "bars" }] },
        { rows: [{ name: "Motor", count: 13, price: 120 }] }
      )
    )

    expect(page!.text).toContain("GHS 1,560.00")
    expect(page!.pieces.map(({ text }) => text)).toContain("1,560")
    expect(page!.pieces.map(({ text }) => text)).toContain("2,000")
  })

  it("draws a list the app works out", async () => {
    const [page] = await pagesOf(
      sections(
        {
          from: {},
          worksFrom: ["rows"],
          name: { column: "option", label: "Option" },
          series: [{ column: "score", as: "bars", label: "Total score" }],
        },
        {
          chart: [
            { option: "ALT-01 (Diesel)", score: 2.850267 },
            { option: "ALT-02 (Biomass)", score: 3.470811 },
            { option: "ALT-03 (Hybrid)", score: 4.506196 },
            { option: "ALT-04 (Solar)", score: 2.8 },
            { option: "ALT-05 (Electric)", score: 2.98798 },
          ],
        }
      )
    )

    for (const words of ["2.85", "3.47", "4.51", "2.8", "2.99"]) {
      expect(page!.pieces.map(({ text }) => text)).toContain(words)
    }

    expect(page!.text).toContain("ALT-01")
    expect(page!.text).toContain("(Electric)")
  })

  it("goes on in a further picture with the same axis, and loses no point", async () => {
    const pages = await pagesOf(
      sections(
        { limit: { name: "Most", number: 45, side: "atMost" } },
        {
          rows: Array.from({ length: 40 }, (_, index) => ({
            name: `N${index + 1}`,
            count: index + 10,
          })),
        }
      )
    )

    const all = pages.flatMap(({ pieces }) => pieces.map(({ text }) => text))
    const times = (words: string) => all.filter((text) => text === words).length

    // Once in the table and once under its bar.
    for (let index = 1; index <= 40; index += 1) {
      expect(times(`N${index}`)).toBe(2)
    }

    const pictures = times("Over Most")

    expect(pictures).toBeGreaterThan(1)
    // The top of the axis, which is no value of the table.
    expect(times("50")).toBe(pictures)
  })

  it("is never on another page than its heading", async () => {
    for (let count = 14; count < 34; count += 3) {
      const text = Array.from({ length: count }, () => "A line.").join("\n")

      const pages = await pagesOf([
        { kind: "text", title: "Before", text },
        ...sections(signs, five).slice(1),
      ])

      const page = pages.find((each) => each.text.includes("The chart"))

      expect(page!.text, `${count} lines`).toContain("Dry ≤ 5°")
      expect(page!.text, `${count} lines`).toContain("°C")
    }
  })

  it("says — when there is no number", async () => {
    const [page] = await pagesOf(sections(signs, { rows: [] }))

    expect(page!.text).toMatch(/The chart —/)
    expect(page!.text).not.toContain("Cap")
  })

  it("is made in Helvetica too", async () => {
    const [page] = await pagesOf(sections({}, five), { fonts: undefined })

    expect(page!.text).toContain("2,500")
  })
})
