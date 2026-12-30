import { describe, expect, it } from "vitest"

import {
  cutLines,
  fittedTable,
  leftOutLine,
  linesOf,
  type TableRoom,
} from "./slide-table"

// Every sign is half as wide as it is high.
const measure = (text: string) => text.length * 0.5

const room = (change: Partial<TableRoom> = {}): TableRoom => ({
  width: 400,
  height: 200,
  size: 10,
  line: 14,
  measure,
  edges: { width: 10, height: 8 },
  ...change,
})

const rows = (count: number, cells: string[]) =>
  Array.from({ length: count }, () => cells)

describe("the rows and columns that fit a slide", () => {
  it("are all of a small table, and nothing is said of it", () => {
    const table = fittedTable(
      { columns: ["ID", "Name"], rows: rows(3, ["A", "B"]) },
      room()
    )

    expect(table.rows).toHaveLength(3)
    // A line around it, its head and three rows.
    expect(table.height).toBe(1 + 4 * 22)
    expect(leftOutLine(table)).toBe("")
  })

  it("are the first rows, with the total kept", () => {
    const table = fittedTable(
      {
        columns: ["ID", "Name"],
        rows: rows(23, ["A", "B"]),
        total: ["Total", "23"],
      },
      room()
    )

    // Nine lines of 22 points fit in 200, less the head and the total.
    expect(table.rows).toHaveLength(7)
    expect(table.total).toEqual(["Total", "23"])
    expect(table.height).toBeLessThanOrEqual(200)
    expect(leftOutLine(table)).toBe("The first 7 of 23 rows.")
  })

  it("leaves out the last columns when their words do not fit beside each other", () => {
    const columns = Array.from({ length: 9 }, (_, index) => `Column-${index}`)

    const table = fittedTable(
      { columns, rows: rows(2, columns), total: columns },
      room()
    )

    // Each needs 8 letters, 40 points and 2 more, beside 10 for its edges.
    expect(table.columns).toEqual(columns.slice(0, 7))
    expect(table.rows[0]).toHaveLength(7)
    expect(table.total).toHaveLength(7)
    expect(leftOutLine(table)).toBe("The first 7 of 9 columns.")
  })

  it("says both", () => {
    const columns = Array.from({ length: 9 }, (_, index) => `Column-${index}`)
    const table = fittedTable({ columns, rows: rows(23, columns) }, room())

    expect(leftOutLine(table)).toBe(
      "The first 8 of 23 rows. The first 7 of 9 columns."
    )
  })

  it("lets one long word take no more than a quarter of the table", () => {
    const table = fittedTable(
      { columns: ["Address", "Name"], rows: [["x".repeat(200), "Pump"]] },
      room()
    )

    expect(table.columns).toHaveLength(2)
    expect(table.rows[0]![0]!.replaceAll("\n", "")).toBe("x".repeat(200))
  })

  it("counts the picture of a cell", () => {
    const table = fittedTable(
      { columns: ["ID"], rows: rows(9, ["A"]) },
      room({ pictureHeight: () => 40 })
    )

    expect(table.rows).toHaveLength(3)
  })

  it("shows at least one row, cut where it is taller than the slide", () => {
    const table = fittedTable(
      { columns: ["Text"], rows: rows(2, ["word ".repeat(2000)]) },
      room()
    )

    expect(table.rows).toHaveLength(1)
    expect(table.rows[0]![0]!.endsWith("…")).toBe(true)
    expect(table.height).toBeLessThanOrEqual(200)
  })

  it("says nothing of a table without rows", () => {
    expect(
      leftOutLine(fittedTable({ columns: ["ID"], rows: [] }, room()))
    ).toBe("")
  })
})

describe("lines", () => {
  const widthOf = (text: string) => text.length

  it("keep their own breaks, wrap between words and break a longer word", () => {
    expect(linesOf("one two\nthree", 6.5, widthOf)).toEqual([
      "one",
      "two",
      "three",
    ])
    expect(linesOf("abcdefgh", 6.5, widthOf)).toEqual(["abcde", "fgh"])
  })

  it("end in … only when some are left out", () => {
    expect(cutLines(["one", "two"], 2, 6.5, widthOf)).toEqual(["one", "two"])
    expect(cutLines(["one", "seven", "x"], 2, 6.5, widthOf)).toEqual([
      "one",
      "seve…",
    ])
  })
})
