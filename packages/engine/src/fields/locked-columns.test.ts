import { describe, expect, it } from "vitest"

import "../testing/test-app"

import type { JsonObject } from "../db/schema"
import { defineTool } from "../tools/define-tool"

import {
  changedLocks,
  hasLocks,
  holdsAnswer,
  lockedColumnsOf,
} from "./locked-columns"

type Given = Parameters<typeof defineTool>[0]["fields"]

type Columns = Extract<Given[number], { type: "table" }>["columns"]

const lock: Given[number] = {
  key: "lock",
  label: "Locked",
  type: "text",
  systemFilled: true,
  hidden: true,
}

const last: Given[number] = {
  key: "last",
  label: "Last number given",
  type: "number",
  systemFilled: true,
  hidden: true,
}

const id: Columns[number] = {
  key: "id",
  label: "ID",
  type: "text",
  numbered: { prefix: "T-", digits: 2, keptIn: "last" },
}

const result: Columns[number] = {
  key: "result",
  label: "Result",
  type: "number",
  lockedWhile: "lock",
}

const state: Columns[number] = {
  key: "state",
  label: "State",
  type: "select",
  options: ["Not yet", "Run"],
  startsAs: "Not yet",
  lockedWhile: "lock",
}

const name: Columns[number] = { key: "name", label: "Name", type: "text" }

const toolWith = (columns: Columns, fields: Given = [lock]) =>
  defineTool({
    id: "T-LOCK",
    name: "Locked columns",
    workbook: "book1",
    tier: "both",
    fields: [
      ...fields,
      last,
      { key: "rows", label: "Rows", type: "table", required: false, columns },
    ],
  })

const { fields } = toolWith([id, name, state, result])

const table = fields.find((field) => field.type === "table")!

const rows: JsonObject[] = [
  { id: "T-01", name: "One", state: "Run", result: 4 },
  { id: "T-02", name: "Two" },
]

const before = { rows }

const [one, two] = rows

const locks = (...after: JsonObject[]) =>
  changedLocks(fields, before, { rows: after })

describe("columns that can be locked", () => {
  it("are locked while their field holds a reason", () => {
    const keys = (values: JsonObject) =>
      lockedColumnsOf(table, values).map(({ key }) => key)

    expect(keys({ lock: "Not safe yet." })).toEqual(["state", "result"])
    expect(keys({ lock: "" })).toEqual([])
    expect(keys({})).toEqual([])
    expect(hasLocks(fields)).toBe(true)
    expect(hasLocks(fields.filter(({ type }) => type !== "table"))).toBe(false)
  })

  it("take a change of any other cell, a new row, and rows in another order", () => {
    expect(locks(one!, two!)).toEqual([])
    expect(locks(two!, { ...one, name: "Other" })).toEqual([])
    expect(locks(one!, { ...two, state: "Not yet", result: null })).toEqual([])
    expect(locks(one!, two!, { id: "T-03", state: "Not yet" })).toEqual([])
    // It has no answer in a locked column.
    expect(locks(one!)).toEqual([])
  })

  it("name their lock when a cell changed, a new row has one filled in, or a row with one went", () => {
    for (const after of [
      [{ ...one, result: 5 }, two!],
      [{ ...one, result: null }, two!],
      [{ ...one, state: "Not yet" }, two!],
      [one!, { ...two, result: 0 }],
      [one!, two!, { id: "T-03", result: 1 }],
      [two!],
      [],
    ]) {
      expect(locks(...after)).toEqual(["lock"])
    }
  })

  it("say which rows hold an answer", () => {
    const columns = lockedColumnsOf(table, { lock: "Not safe yet." })

    expect(rows.map((row) => holdsAnswer(columns, row))).toEqual([true, false])
  })

  it("are refused without a hidden lock, kept IDs or a cell people type in", () => {
    expect(() => toolWith([id, result], [])).toThrow(/locked by lock/)
    expect(() => toolWith([id, result], [{ ...lock, hidden: false }])).toThrow(
      /locked by lock/
    )
    expect(() => toolWith([name, result])).toThrow(/keep their IDs/)
    expect(() => toolWith([id, { ...result, systemFilled: true }])).toThrow(
      /plain cell/
    )
  })
})
