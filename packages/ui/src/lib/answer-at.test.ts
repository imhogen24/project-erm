import type { FormValues } from "@imhogen/engine/fields/values"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import { answerAt } from "@imhogen/ui/lib/answer-at"

// SAFETY: every key left out may be left out of a definition.
const tool = {
  id: "A form",
  name: "A form",
  workbook: "none",
  tier: "both",
  fields: [
    { key: "isSafe", label: "Safe", type: "boolean", required: true },
    { key: "title", label: "Title", type: "text", required: true },
    {
      key: "rows",
      label: "Rows",
      type: "table",
      columns: [
        { key: "text", label: "Text", type: "text", required: true },
        { key: "isDone", label: "Done", type: "boolean" },
      ],
    },
    {
      key: "path",
      label: "Path",
      type: "itemGrid",
      required: true,
      itemsFrom: { field: "concepts", column: "id", describedBy: "name" },
      rows: {
        from: { field: "functions", column: "id", shows: [] },
      },
      before: [],
      after: [],
      cells: [{ key: "pick", label: "Pick", type: "pick" }],
    },
  ],
} as ToolDefinition

const A = { letter: "A", text: "Drum" }

const saved: FormValues = {
  rows: [{ text: "a" }],
  concepts: [{ id: "C-01", name: "One" }],
  functions: [{ id: "F-1" }, { id: "F-2" }],
  path: { own: {}, cells: { "C-01": { "F-2": { pick: A } } } },
}

const changes = (
  at: { field: string; row?: number; column?: string },
  held: FormValues
) =>
  answerAt(tool, { ...saved, ...held }, { ...at, message: "Required" }) !==
  answerAt(tool, saved, { ...at, message: "Required" })

const pathWith = (row: string) => ({
  path: {
    own: {},
    cells: { "C-01": { "F-2": { pick: A }, [row]: { pick: A } } },
  },
})

describe("whether a missing answer was given", () => {
  it("is no for an unticked box the form fills in, and yes once it is ticked", () => {
    expect(changes({ field: "isSafe" }, { isSafe: false })).toBe(false)
    expect(changes({ field: "isSafe" }, { isSafe: true })).toBe(true)
  })

  it("is no for a text the form holds empty, and yes once it is typed", () => {
    expect(changes({ field: "title" }, { title: "" })).toBe(false)
    expect(changes({ field: "title" }, { title: "One" })).toBe(true)
  })

  it("is asked of a table's cell alone, and of the row where no cell is named", () => {
    const ticked = { rows: [{ text: "a", isDone: true }] }
    const filled = { rows: [{ text: "a", isDone: false }] }

    expect(changes({ field: "rows", row: 0, column: "text" }, ticked)).toBe(
      false
    )
    expect(changes({ field: "rows", row: 0, column: "isDone" }, ticked)).toBe(
      true
    )
    expect(changes({ field: "rows", row: 0 }, filled)).toBe(false)
    expect(changes({ field: "rows", row: 0 }, ticked)).toBe(true)
  })

  it("is yes for a grid's pick once it is picked, and no for a pick beside it", () => {
    const first = { field: "path", row: 0, column: "C-01 pick" }

    expect(changes(first, {})).toBe(false)
    expect(changes(first, pathWith("F-1"))).toBe(true)
    expect(changes(first, pathWith("F-3"))).toBe(false)
    expect(changes({ field: "path", column: "C-01" }, pathWith("F-1"))).toBe(
      true
    )
  })
})
