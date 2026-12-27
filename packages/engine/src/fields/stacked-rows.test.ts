import { describe, expect, it } from "vitest"

import "../testing/test-app"

import { defineTool, type ToolInput } from "../tools/define-tool"

import { withRowMoved } from "./moved-row"
import { tableProblems } from "./own-rows"

type Table = Extract<ToolInput["fields"][number], { type: "table" }>

const chapter = (changed: Partial<Table> = {}) =>
  defineTool({
    id: "CH-01",
    name: "Chapter",
    workbook: "WB01",
    tier: "both",
    fields: [
      {
        key: "sections",
        label: "Sections",
        type: "table",
        layout: "stacked",
        movableRows: true,
        columns: [
          { key: "heading", label: "Heading", type: "text", required: true },
          { key: "picture", label: "Picture", type: "drawing" },
        ],
        ...changed,
      },
    ],
  })

describe("a row that moves", () => {
  const rows = [
    { heading: "One" },
    { heading: "Two", picture: "canvas" },
    { heading: "Three" },
  ]

  it("goes up or down with everything in it", () => {
    expect(withRowMoved(rows, 1, 0)).toEqual([rows[1], rows[0], rows[2]])
    expect(withRowMoved(rows, 1, 2)).toEqual([rows[0], rows[2], rows[1]])
  })

  it("stays where there is no place to go", () => {
    expect(withRowMoved(rows, 0, -1)).toEqual(rows)
    expect(withRowMoved(rows, 2, 3)).toEqual(rows)
    expect(withRowMoved(rows, 5, 0)).toEqual(rows)
  })
})

describe("a stacked table", () => {
  it("holds what a person writes in rows they add", () => {
    expect(chapter().fields).toHaveLength(1)
    expect(() => chapter({ fixedRows: [{ heading: "Set" }] })).toThrow(
      "A stacked table holds rows the person adds"
    )
    expect(() =>
      chapter({
        columns: [{ key: "sn", label: "SN", type: "text", numbered: true }],
      })
    ).toThrow("A stacked table holds rows the person adds")
  })

  it("may have rows that move, as a plain table may", () => {
    expect(chapter().fields[0]).toMatchObject({ movableRows: true })
    expect(chapter({ layout: "table" }).fields[0]).toMatchObject({
      movableRows: true,
    })
  })
})

describe("fewer rows than a table must have", () => {
  const said = (changed: Partial<Table>) =>
    tableProblems(chapter({ leastRows: 1, ...changed }).fields, {
      sections: [],
    }).map(({ message }) => message)

  it("are named in the words of the table, or the usual ones", () => {
    expect(said({ leastRowsMessage: "Add at least one section." })).toEqual([
      "Add at least one section.",
    ])
    expect(said({ leastRows: 3 })).toEqual(["Add at least 3 rows."])
    expect(() => chapter({ leastRowsMessage: "Add one." })).toThrow(
      "Only a table with a least number of rows says so"
    )
  })
})
