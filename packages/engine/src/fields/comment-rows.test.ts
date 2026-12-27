import { describe, expect, it } from "vitest"

import { waitingId } from "./kept-ids"
import { namedRows, rowKeyColumn, rowNameAt } from "./comment-rows"

const column = (key: string) => ({
  key,
  label: key,
  type: "text" as const,
  required: false,
})

const table = {
  key: "rows",
  label: "Rows",
  type: "table" as const,
  required: false,
  columns: [column("step"), column("note")],
}

const kept = {
  ...table,
  columns: [
    {
      ...column("id"),
      numbered: { prefix: "DS-", digits: 3, keptIn: "last" },
    },
    column("note"),
  ],
}

describe("the rows of a table that take comments", () => {
  it("are those with an ID that stays, and none that waits for it", () => {
    expect(
      namedRows(kept, [{ id: "DS-004" }, { id: waitingId() }, { note: "x" }])
    ).toEqual([{ key: "DS-004", name: "DS-004" }, undefined, undefined])
  })

  it("are the fixed ones, answered or not, and none added after them", () => {
    const fixed = {
      ...table,
      fixedRows: [{ step: "1. Plan" }, { step: "2. Buy" }],
    }

    expect(namedRows(fixed, [{}, { note: "x" }, { step: "Mine" }])).toEqual([
      { key: "1. Plan", name: "1. Plan" },
      { key: "2. Buy", name: "2. Buy" },
      undefined,
    ])
  })

  it("are none of a table whose rows have only a place, or that the app fills in", () => {
    const numbered = {
      ...table,
      columns: [{ ...column("sn"), numbered: true as const }, column("note")],
    }

    expect(namedRows(numbered, [{ note: "x" }])).toEqual([])
    expect(
      rowKeyColumn({ ...table, readOnly: true, fixedRows: [{ step: "1" }] })
    ).toBeUndefined()
    expect(rowKeyColumn({ ...kept, systemFilled: true })).toBeUndefined()
  })
})

describe("rowNameAt", () => {
  it("is the row's text, or its place while that is empty", () => {
    expect(rowNameAt("Easy to clean", 2)).toBe("Easy to clean")
    expect(rowNameAt("  ", 2)).toBe("Row 3")
  })
})
