import { describe, expect, it } from "vitest"

import { columnShares, fittedWidths } from "./table-widths"

describe("PDF table column widths", () => {
  it("gives a column room for its longest word, so a code never spills over", () => {
    const [code, empty] = columnShares(
      ["Part Number", "Level 6"],
      [["MSL-MS-100-A00", "—"]]
    )

    expect(code).toBeGreaterThan(empty! * 3)
  })

  it("keeps one very long word from squeezing a code beside it", () => {
    const [code, long] = columnShares(
      ["Part Number", "Notes"],
      [["MSL-MS-100-A00", "W".repeat(100)]]
    )

    expect(long).toBeLessThan(code! * 2)
  })

  it("gives every column at least the least share", () => {
    expect(columnShares(["#"], [["1"]])).toEqual([2.5])
  })

  it("sizes a picture column for its thumbnail, not its file's name", () => {
    expect(
      columnShares(["Image"], [["a-very-long-file-name.png"]], new Set([0]))
    ).toEqual([5])
  })
})

// A font whose every letter is as wide as it is high, and a tenth more in bold.
const measure = (text: string, bold: boolean) => text.length * (bold ? 1.1 : 1)

const total = (widths: number[]) =>
  widths.reduce((sum, width) => sum + width, 0)

describe("column widths in a font that is measured", () => {
  const fitted = (header: string[], rows: string[][], width: number) =>
    fittedWidths(header, rows, { measure, size: 10, width })

  it("fills the table, with room for every column's longest word in bold", () => {
    const widths = fitted(
      ["Verification", "Up"],
      [["short", "a text of several words"]],
      400
    )

    expect(total(widths)).toBeCloseTo(400)
    expect(widths[0]).toBeGreaterThanOrEqual(12 * 1.1 * 10)
    expect(widths[1]).toBeGreaterThanOrEqual(7 * 1.1 * 10)
  })

  it("lets a short column have its whole line before a long one gets more", () => {
    const [short] = fitted(
      ["Role", "Notes"],
      [["DE, AN", "many words that go on over several lines of it".repeat(3)]],
      500
    )

    expect(short).toBeGreaterThanOrEqual(6 * 10)
  })

  it("takes from the widest when the words alone are wider than the table", () => {
    const widths = fitted(["ID", "Link"], [["DS-001", "x".repeat(200)]], 300)

    expect(total(widths)).toBeCloseTo(300)
    expect(widths[0]).toBeGreaterThanOrEqual(6 * 1.1 * 10)
  })
})
