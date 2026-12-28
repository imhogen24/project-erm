import { describe, expect, it } from "vitest"

import { defineTool, type TableField } from "../tools/define-tool"
import { withoutEmptyTables } from "./left-out-tables"

const machines: TableField = {
  key: "machines",
  label: "Finished machines",
  type: "table",
  required: false,
  rowsFrom: { given: true, field: "machines", keyedBy: "machine" },
  leftOutWhenEmpty: true,
  columns: [
    { key: "machine", label: "Machine", type: "text", systemFilled: true },
    { key: "zone", label: "Zone", type: "text" },
  ],
}

const toolWith = (table: TableField) =>
  defineTool({
    id: "test-left-out",
    name: "Left out",
    workbook: "test",
    fields: [{ key: "note", label: "Note", type: "text" }, table],
  })

const keysOf = ({ fields }: { fields: { key: string }[] }) =>
  fields.map(({ key }) => key)

describe("a table that is left out while it has no rows", () => {
  const tool = toolWith(machines)

  it("is there only with a row", () => {
    expect(
      keysOf(withoutEmptyTables(tool, { machines: [{ machine: "EQ-02" }] }))
    ).toEqual(["note", "machines"])
    expect(keysOf(withoutEmptyTables(tool, { machines: [] }))).toEqual(["note"])
    expect(keysOf(withoutEmptyTables(tool, {}))).toEqual(["note"])
  })

  it("leaves every other tool as it is", () => {
    const other = toolWith({ ...machines, leftOutWhenEmpty: undefined })

    expect(withoutEmptyTables(other, {})).toBe(other)
  })
})

describe("a table whose rows the app gives", () => {
  it("comes from no tool, and nobody adds rows to it", () => {
    for (const more of [{ tool: "other" }, { addRows: true }]) {
      expect(() =>
        toolWith({ ...machines, rowsFrom: { ...machines.rowsFrom!, ...more } })
      ).toThrow("Rows the app gives come from no tool and are not added to")
    }
  })

  it("is the only one that can be left out, and never when required", () => {
    const typed = { ...machines, rowsFrom: undefined }

    for (const table of [typed, { ...machines, required: true }]) {
      expect(() => toolWith(table)).toThrow(
        "Only a table of rows the app gives, which is not required, is left out"
      )
    }
  })
})
