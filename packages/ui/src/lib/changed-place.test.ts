import { expect, it } from "vitest"

import { changedPlace } from "./changed-place"

const table = { key: "rows", type: "table" }

it("is the cell that differs", () => {
  expect(
    changedPlace(
      table,
      [
        { id: "1", text: "a" },
        { id: "2", text: "b" },
      ],
      [
        { id: "1", text: "a" },
        { id: "2", text: "c" },
      ]
    )
  ).toEqual({ field: "rows", row: 1, column: "text" })
})

it("is the table when a row went away, and the row when it came back", () => {
  const [one, two] = [{ id: "1" }, { id: "2" }]

  expect(changedPlace(table, [one, two], [two])).toEqual({ field: "rows" })
  expect(changedPlace(table, [two], [one, two])).toEqual({
    field: "rows",
    row: 0,
  })
})

it("is the cell of a grid, by its item and its row", () => {
  const grid = (score: number) => ({
    own: {},
    cells: { C1: { "1": { score } }, C2: { "1": { score: 1 } } },
  })

  expect(
    changedPlace({ key: "grid", type: "itemGrid" }, grid(1), grid(2))
  ).toEqual({ field: "grid", gridCell: { item: "C1", at: "C1/1/score" } })
})

it("is the field itself for a single answer", () => {
  expect(changedPlace({ key: "aim", type: "text" }, "a", "b")).toEqual({
    field: "aim",
  })
})
