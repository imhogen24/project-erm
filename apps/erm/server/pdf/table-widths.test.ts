import { describe, expect, it } from "vitest"

import { columnShares } from "./table-widths"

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
