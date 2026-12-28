import { describe, expect, it } from "vitest"

import "../testing/test-app"

import type { JsonObject } from "../db/schema"
import { rowNumber } from "../fields/fixed-rows"
import { shownIds, keptColumnsOf } from "../fields/kept-ids"
import { tableProblems, withOwnRows } from "../fields/own-rows"
import { keptRowPicks, withoutRow } from "../fields/row-options"
import { defineTool, type ToolInput } from "../tools/define-tool"
import { listTools, registerTool } from "../tools/registry"

import {
  givenIdsOf,
  idsGivenBy,
  withGivenIds,
  withIdsGivenBy,
  withoutLastNumbers,
  withoutUnusedCells,
} from "./kept-ids"
import {
  rowNameOf,
  UnknownToolError,
  validateAgainst,
  validateRecord,
  WRONG_ID,
} from "./validate"

type Table = Extract<ToolInput["fields"][number], { type: "table" }>

const last = {
  key: "last",
  label: "Last",
  type: "number",
  systemFilled: true,
  hidden: true,
} as const

const rows: Table = {
  key: "rows",
  label: "Rows",
  type: "table",
  leastRows: 2,
  rowName: { column: "id", fallback: "Row" },
  columns: [
    {
      key: "id",
      label: "ID",
      type: "text",
      numbered: { prefix: "R-", digits: 3, keptIn: "last" },
    },
    { key: "text", label: "Text", type: "text", required: true },
    { key: "how", label: "How", type: "select", options: ["One", "Two"] },
    {
      key: "second",
      label: "Second",
      type: "number",
      usedWhen: { column: "how", is: ["Two"] },
    },
  ],
}

const picks: Table = {
  key: "picks",
  label: "Picks",
  type: "table",
  columns: [
    {
      key: "of",
      label: "Of",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [{ field: "rows", column: "id", describedBy: "text" }],
    },
  ],
}

// Rows that name each other, such as the stages of a process.
const steps: Table = {
  key: "steps",
  label: "Steps",
  type: "table",
  columns: [
    {
      key: "id",
      label: "ID",
      type: "text",
      numbered: { prefix: "S-", digits: 2, keptIn: "lastStep" },
    },
    { key: "text", label: "Text", type: "text" },
    {
      key: "after",
      label: "After",
      type: "select",
      options: ["-"],
      optionsFromKeptRows: { describedBy: "text" },
    },
  ],
}

const input: ToolInput = {
  id: "KEPT",
  name: "Kept",
  workbook: "book1",
  fields: [rows, last, picks, steps, { ...last, key: "lastStep" }],
}

const tool = defineTool(input)

registerTool(tool)

const WRONG = "The app gives these IDs. Reload the page."

const texts = (...all: string[]) => all.map((text) => ({ text }))

const ids = (payload: ReturnType<typeof withGivenIds>) =>
  givenIdsOf("KEPT", payload)!.rows

const refused = (run: () => object) => {
  try {
    run()

    return "it was not refused"
  } catch (error) {
    return error
  }
}

describe("the IDs a table keeps", () => {
  const first = withGivenIds("KEPT", undefined, { rows: texts("a", "b", "c") })

  it("are given to new rows in order, with the highest number kept", () => {
    expect(first).toEqual({
      rows: [
        { id: "R-001", text: "a" },
        { id: "R-002", text: "b" },
        { id: "R-003", text: "c" },
      ],
      last: 3,
    })
  })

  it("stay when another row is removed, and a removed one is never given again", () => {
    const [a, , c] = [
      { id: "R-001", text: "a" },
      { id: "R-002", text: "b" },
      { id: "R-003", text: "c" },
    ]

    const fewer = withGivenIds("KEPT", first, { rows: [a!, c!] })

    expect(ids(fewer)).toEqual(["R-001", "R-003"])

    // The last one too, which the rows no longer tell.
    const lastGone = withGivenIds("KEPT", fewer, { rows: [a!] })

    const again = withGivenIds("KEPT", lastGone, {
      rows: [a!, { text: "new" }],
    })

    expect(ids(again)).toEqual(["R-001", "R-004"])

    // Also once every row was removed.
    const none = withGivenIds("KEPT", again, { last: 4 })

    expect(none).toEqual({ last: 4 })
    expect(ids(withGivenIds("KEPT", none, { rows: texts("x") }))).toEqual([
      "R-005",
    ])
  })

  it.each<[string, JsonObject[], number]>([
    ["invented", [{ id: "R-009", text: "a" }], 0],
    ["of another form", [{ id: "mine", text: "a" }], 0],
    [
      "repeated",
      [
        { id: "R-001", text: "a" },
        { id: "R-001", text: "b" },
      ],
      1,
    ],
    [
      "repeated behind a row that was moved",
      [
        { id: "R-003", text: "c" },
        { id: "R-001", text: "a" },
        { id: "R-003", text: "b" },
      ],
      2,
    ],
    [
      "changed to the next one",
      [
        { id: "R-001", text: "a" },
        { id: "R-004", text: "b" },
      ],
      1,
    ],
  ])("are refused when one is %s", (_, sent, row) => {
    expect(
      refused(() => withGivenIds("KEPT", first, { rows: sent }))
    ).toMatchObject({
      errors: [{ field: "rows", row, column: "id", message: WRONG }],
    })
  })

  it("stay with their rows in another order", () => {
    const moved = [
      { id: "R-003", text: "c" },
      { id: "R-001", text: "a" },
      { id: "R-002", text: "b" },
    ]

    expect(withGivenIds("KEPT", first, { rows: moved })).toEqual({
      rows: moved,
      last: 3,
    })
  })

  it("go to new rows in the order they were added, wherever they were moved to", () => {
    const sent = [
      { id: "new:12", text: "second" },
      { id: "R-002", text: "b" },
      { id: "new:9", text: "first" },
      { id: "R-001", text: "a" },
    ]

    const next = withGivenIds("KEPT", first, { rows: sent })

    expect(ids(next)).toEqual(["R-005", "R-002", "R-004", "R-001"])
    expect(next.last).toBe(5)
    // The form shows the same ones before the save.
    expect(shownIds(keptColumnsOf(tool.fields)[0]!, sent, 3)).toEqual(ids(next))
  })

  it("are never taken from a first save", () => {
    expect(
      refused(() =>
        withGivenIds("KEPT", undefined, { rows: [{ id: "R-001" }] })
      )
    ).toMatchObject({ errors: [{ message: WRONG }] })
  })

  it("name a row wherever it is named", () => {
    const table = tool.fields[0]!
    const row = { id: "R-007", text: "g" }

    expect(table.type === "table" && rowNameOf(table, row, 0)).toBe("Row R-007")
    expect(table.type === "table" && rowNumber(table.columns[0]!, 0, row)).toBe(
      "R-007"
    )
  })

  it("show on a new row before it is saved", () => {
    const [kept] = keptColumnsOf(tool.fields)

    expect(
      shownIds(kept!, [{ id: "R-002" }, { id: "new:1" }, { id: "" }], 12)
    ).toEqual(["R-002", "R-013", "R-014"])
  })

  it("count without being listed as a change, and are not written by a person", () => {
    expect(withoutLastNumbers("KEPT", first)).toEqual({ rows: first.rows })
    expect(
      validateRecord("KEPT", { last: 99 }, { forSubmit: false })
    ).toMatchObject({ ok: false, errors: [{ field: "last" }] })
  })
})

describe("cells used only for some options", () => {
  it("are emptied where the choice does not use them", () => {
    expect(
      withoutUnusedCells("KEPT", {
        rows: [
          { text: "a", how: "One", second: 2 },
          { text: "b", how: "Two", second: 2 },
          { text: "c", second: 2 },
        ],
      })
    ).toEqual({
      rows: [
        { text: "a", how: "One" },
        { text: "b", how: "Two", second: 2 },
        { text: "c" },
      ],
    })
  })

  it("are needed at submit only where it does", () => {
    expect(
      validateRecord(
        "KEPT",
        {
          rows: [
            { text: "a", how: "One" },
            { text: "b", how: "Two" },
          ],
        },
        { forSubmit: true }
      )
    ).toEqual({
      ok: false,
      errors: [
        {
          field: "rows",
          row: 1,
          column: "second",
          message: expect.stringContaining("Required"),
        },
      ],
    })
  })
})

describe("the least number of rows", () => {
  it("is asked for at submit, once, and not of a draft", () => {
    const short: JsonObject[] = [{}, { rows: [] }, { rows: texts("a") }]

    for (const payload of short) {
      const checked = validateRecord("KEPT", payload, { forSubmit: true })

      expect(checked).toEqual({
        ok: false,
        errors: [{ field: "rows", message: "Add at least 2 rows." }],
      })
      expect(validateRecord("KEPT", payload, { forSubmit: false }).ok).toBe(
        true
      )
    }
  })
})

describe("a list of another table of the same record", () => {
  const values = {
    rows: [
      { id: "R-001", text: "First" },
      { id: "R-002", text: " " },
      { id: "new:1", text: "Not saved" },
    ],
    picks: [{ of: "R-001" }, { of: "R-001, R-002" }],
  }

  it("offers each row with an ID and a description, as they are now", () => {
    const table = withOwnRows(tool.fields[2]!, values)

    expect(
      table.type === "table" &&
        table.columns[0]!.type === "select" &&
        table.columns[0]!.options
    ).toEqual(["R-001: First"])
  })

  it("finds a pick that is gone, and too few rows, as they are typed", () => {
    expect(tableProblems(tool.fields, values)).toEqual([
      {
        field: "picks",
        row: 1,
        column: "of",
        message: "R-002 is not one of the options",
      },
    ])
    expect(tableProblems(tool.fields, { rows: texts("a") })).toEqual([
      { field: "rows", message: "Add at least 2 rows." },
    ])
  })
})

describe("a pick of another row by the ID it keeps", () => {
  const table = tool.fields[3]!

  const held = [
    { id: "S-01", text: "Load", after: "-" },
    { id: "S-02", text: "Peel", after: "S-01" },
    { id: "S-03", text: "Grate", after: "S-02" },
    { id: "S-04", text: " ", after: "" },
    { id: "new:1", text: "Not saved", after: "" },
  ]

  const picksIn = (rowIndex: number) =>
    table.type === "table"
      ? keptRowPicks(table.columns, table.columns[2]!, held, rowIndex)
      : undefined

  it("offers every other row that has an ID and a name", () => {
    expect(picksIn(1)).toEqual([
      { id: "S-01", option: "S-01: Load" },
      { id: "S-03", option: "S-03: Grate" },
    ])
    expect(
      table.type === "table" &&
        keptRowPicks(table.columns, table.columns[1]!, held, 1)
    ).toBeUndefined()
  })

  it("stays as it is when a row is removed, and only a pick of that one is wrong", () => {
    const fewer =
      table.type === "table" ? withoutRow(table.columns, held, 1) : []

    expect(fewer.map(({ id, after }) => [id, after])).toEqual([
      ["S-01", "-"],
      ["S-03", "S-02"],
      ["S-04", ""],
      ["new:1", ""],
    ])

    const wrong = {
      field: "steps",
      row: 1,
      column: "after",
      message: "S-02 is not one of the options",
    }

    expect(tableProblems([table], { steps: fewer })).toEqual([wrong])

    const payload = {
      rows: texts("a", "b"),
      steps: fewer.slice(0, 2),
    }

    expect(validateRecord("KEPT", payload, { forSubmit: true })).toEqual({
      ok: false,
      errors: [wrong],
    })
    // A draft keeps it.
    expect(validateRecord("KEPT", payload, { forSubmit: false }).ok).toBe(true)
  })

  it("is never the row itself, at submit", () => {
    expect(
      validateRecord(
        "KEPT",
        {
          rows: texts("a", "b"),
          steps: [{ id: "S-01", text: "Load", after: "S-01" }],
        },
        { forSubmit: true }
      )
    ).toMatchObject({ ok: false, errors: [{ row: 0, column: "after" }] })
  })
})

describe("a definition that cannot work", () => {
  const define = (fields: ToolInput["fields"]) => () =>
    defineTool({ ...input, id: "BAD", fields })

  const changed = <Wrong extends object>(
    column: Wrong,
    at: number,
    from = rows
  ): Table => ({
    ...from,
    // SAFETY: a definition that is wrong on purpose.
    columns: from.columns.map((each, index) =>
      index === at ? { ...each, ...column } : each
    ) as Table["columns"],
  })

  it.each<[string, ToolInput["fields"], string]>([
    ["no field to count in", [rows], "keeps its numbers in a hidden system"],
    [
      "a count people see",
      [rows, { ...last, hidden: false }],
      "keeps its numbers in a hidden system",
    ],
    [
      "one count for two tables",
      [rows, { ...rows, key: "others" }, last],
      "keeps its numbers in a hidden system",
    ],
    [
      "kept IDs on fixed rows",
      [{ ...rows, leastRows: undefined, fixedRows: [{ text: "a" }] }, last],
      "rows are all added by the person",
    ],
    [
      "rows that move beside fixed ones",
      [
        {
          ...rows,
          columns: rows.columns.slice(1),
          leastRows: undefined,
          fixedRows: [{ text: "a" }],
          movableRows: true,
        },
      ],
      "has rows that can be moved",
    ],
    [
      "rows that move, with a pick of a row by its place",
      [
        {
          ...changed({ optionsFromRows: { prefix: "Row " } }, 2),
          movableRows: true,
        },
        last,
      ],
      "has rows that can be moved",
    ],
    [
      "a cell used for an option that is not there",
      [changed({ usedWhen: { column: "how", is: ["Three"] } }, 3), last],
      "A cell used for some options",
    ],
    [
      "a pick of the rows by an ID they do not keep",
      [changed({ numbered: true }, 0, steps)],
      "One pick of another row by its ID",
    ],
    [
      "a list of a table that is not there",
      [
        changed(
          { optionsFrom: [{ field: "no", column: "id", describedBy: "text" }] },
          0,
          picks
        ),
      ],
      "lists another table of the tool first",
    ],
  ])("is refused: %s", (_, fields, message) => {
    expect(define(fields)).toThrow(message)
  })
})

describe("a grid whose rows are those of a table of its own record", () => {
  const grid = (from: {
    field: string
    shows?: string
  }): ToolInput["fields"][number] => ({
    key: "levels",
    label: "Levels",
    type: "itemGrid",
    required: true,
    itemsFrom: { field: "rows", column: "id", describedBy: "text" },
    itemName: "row",
    rowName: { one: "row", many: "rows" },
    rows: {
      from: {
        field: from.field,
        column: "id",
        shows: [{ key: from.shows ?? "id", label: "ID" }],
      },
    },
    before: [],
    after: [],
    cells: [
      { key: "v", label: "V", type: "number", min: 0, max: 9, decimals: 0 },
    ],
    foot: [],
  })

  const define = (from: { field: string; shows?: string }) => () =>
    defineTool({
      ...input,
      id: "Of its own rows",
      fields: [rows, last, grid(from)],
    })

  it("is refused where that table keeps no IDs, or has no such column", () => {
    const REFUSED = "levels takes its rows from a table of the tool"

    expect(define({ field: "no" })).toThrow(REFUSED)
    expect(define({ field: "rows", shows: "no" })).toThrow(REFUSED)
    expect(define({ field: "rows" })).not.toThrow()
  })

  it("gives a new row its answers, and drops those of a removed one", () => {
    const tool = define({ field: "rows" })()

    const saved = withIdsGivenBy(tool, undefined, {
      rows: [{ text: "a" }, { text: "b" }],
      levels: { cells: { "#1": { "#0": { v: 1 }, "#1": { v: 2 } } } },
    })

    const first = "R-001"
    const second = "R-002"

    expect(saved.levels).toMatchObject({
      cells: { [second]: { [first]: { v: 1 }, [second]: { v: 2 } } },
    })

    const left = withIdsGivenBy(tool, saved, {
      ...saved,
      rows: [{ id: second, text: "b" }],
    })

    expect(left.levels).toMatchObject({
      cells: { [second]: { [second]: { v: 2 } } },
    })
    expect(JSON.stringify(left.levels)).not.toContain(first)
  })
})

describe("a definition that is not registered", () => {
  const form = defineTool({
    id: "A form of its own",
    name: "A form",
    workbook: "none",
    fields: [rows, last],
  })

  it("is checked, and found by nobody who looks for a tool", () => {
    expect(
      validateAgainst(
        form,
        { rows: [{ text: 1, how: "Three" }], other: "x" },
        { forSubmit: false }
      )
    ).toMatchObject({ ok: false })
    expect(
      validateAgainst(form, { rows: [{ how: "One" }] }, { forSubmit: false })
    ).toMatchObject({ ok: true })
    expect(
      validateAgainst(form, { rows: [{ how: "One" }] }, { forSubmit: true })
    ).toMatchObject({ ok: false })
    expect(() => validateRecord(form.id, {}, { forSubmit: false })).toThrow(
      UnknownToolError
    )
    expect(listTools().map(({ id }) => id)).not.toContain(form.id)
  })

  it("gives its rows IDs, which never change", () => {
    const first = withIdsGivenBy(form, undefined, {
      rows: [{ text: "a" }, { text: "b" }],
    })

    expect(idsGivenBy(form, first)).toEqual({ rows: ["R-001", "R-002"] })

    const next = withIdsGivenBy(form, first, {
      rows: [{ id: "R-002", text: "b" }, { text: "c" }],
    })

    expect(idsGivenBy(form, next)).toEqual({ rows: ["R-002", "R-003"] })
    expect(() =>
      withIdsGivenBy(form, next, { rows: [{ id: "R-001", text: "a" }] })
    ).toThrow(WRONG_ID)
  })
})
