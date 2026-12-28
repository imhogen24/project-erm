import { afterEach, describe, expect, it } from "vitest"

import "../testing/test-app"

import type { Database } from "../db"
import type { JsonObject } from "../db/schema"
import { sectionsOf } from "../pdf/record-document"
import { defineRecordHooks } from "../records/hooks"
import { toolOnProject, withNeededCells } from "../records/unneeded-rows"
import { validateAgainst } from "../records/validate"
import { defineTool, type TableField } from "../tools/define-tool"
import { tools } from "../tools/registry"

import { startingFixedRows } from "./fixed-rows"
import { withoutUnneededCells, withUnneededRows } from "./unneeded-rows"

// The test app's F7: three fixed checks, of which a project may need fewer.
const checks = defineTool({
  id: "F7",
  name: "Checks",
  workbook: "book1",
  fields: [
    {
      key: "checks",
      label: "Checks",
      type: "table",
      onlyFixedRows: true,
      fixedRows: [{ id: "A" }, { id: "B" }, { id: "C" }],
      columns: [
        { key: "id", label: "ID", type: "text" },
        { key: "needed", label: "Needed?", type: "text", systemFilled: true },
        {
          key: "result",
          label: "Result",
          type: "select",
          options: ["Pending", "Pass"],
          startsAs: "Pending",
          required: true,
        },
        { key: "note", label: "Note", type: "text" },
      ],
    },
  ],
})

if (!tools.getTool("F7")) {
  tools.registerTool(checks)
}

afterEach(() => {
  defineRecordHooks({})
})

const some = withUnneededRows(checks, new Map([["checks", [1]]]))

const tableIn = (tool: typeof checks) =>
  tool.fields.find((field): field is TableField => field.type === "table")!

const typed: JsonObject = {
  checks: ["A", "B", "C"].map((id) => ({ id, result: "Pass", note: "Seen" })),
}

const project = { projectId: "p", toolId: "F7" }

// The hook of these tests asks no database.
// SAFETY: nothing reads it.
const database = {} as Database

describe("a fixed row the project does not need", () => {
  it("loses what was typed in it, and keeps what the row fixes and the app fills in", () => {
    const values: JsonObject = {
      checks: [
        { id: "A", result: "Pass" },
        { id: "B", needed: "No", result: "Pass", note: "Seen" },
        { id: "C", note: "Seen" },
      ],
    }

    expect(withoutUnneededCells(some, values)).toEqual({
      checks: [
        { id: "A", result: "Pass" },
        { id: "B", needed: "No" },
        { id: "C", note: "Seen" },
      ],
    })
    expect(withoutUnneededCells(checks, values)).toEqual(values)
    expect(withoutUnneededCells(some, {})).toEqual({})
  })

  it("starts on no option and is never asked for, while every other row is", () => {
    expect(startingFixedRows(tableIn(some))).toEqual([
      { id: "A", result: "Pending" },
      { id: "B" },
      { id: "C", result: "Pending" },
    ])

    const empty = { checks: [{ id: "A" }, { id: "B" }, { id: "C" }] }

    const asked = (tool: typeof checks) => {
      const checked = validateAgainst(tool, empty, { forSubmit: true })

      return checked.ok ? [] : checked.errors.map(({ row }) => row)
    }

    expect(asked(some)).toEqual([0, 2])
    expect(asked(checks)).toEqual([0, 1, 2])
  })

  it("prints - in the cells a person would type", () => {
    const [section] = sectionsOf(some, {
      checks: [
        { id: "A", needed: "Yes", result: "Pass", note: "Seen" },
        { id: "B", needed: "No", result: "Pass", note: "Seen" },
        { id: "C", needed: "Yes" },
      ],
    })

    expect(section).toMatchObject({
      kind: "table",
      rows: [
        ["A", "Yes", "Pass", "Seen"],
        ["B", "No", "-", "-"],
        ["C", "Yes", "—", "—"],
      ],
    })
  })
})

describe("the hook that says which rows those are", () => {
  it("is asked for the project and the tool of the record", async () => {
    const asked: object[] = []

    defineRecordHooks({
      unneededRows: async (_, record) => {
        asked.push(record)

        return new Map([["checks", [0, 1]]])
      },
    })

    expect(await withNeededCells(database, project, typed)).toEqual({
      checks: [
        { id: "A" },
        { id: "B" },
        { id: "C", result: "Pass", note: "Seen" },
      ],
    })
    expect(asked).toEqual([project])
  })

  it("changes nothing when an app has none", async () => {
    defineRecordHooks({})

    expect(await toolOnProject(database, project)).toBe(tools.getTool("F7"))
    expect(await withNeededCells(database, project, typed)).toEqual(typed)
  })
})
