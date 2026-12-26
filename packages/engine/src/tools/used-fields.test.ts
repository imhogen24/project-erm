import { describe, expect, it } from "vitest"

import "../testing/test-app"

import { defineTool, type ToolInput } from "./define-tool"
import { usedFields } from "./used-fields"

const usesOf = (fields: ToolInput["fields"], rest: Partial<ToolInput> = {}) =>
  usedFields(
    defineTool({ id: "F9", name: "Later", workbook: "book1", ...rest, fields })
  )

const text = { key: "note", label: "Note", type: "text" } as const

describe("the fields of other tools a definition names", () => {
  it("are none for a tool on its own, or one that reads the web request", () => {
    expect(
      usesOf([text, { ...text, key: "name", inherited: { request: "name" } }])
    ).toEqual([])
  })

  it("have the source of an inherited field", () => {
    expect(
      usesOf([{ ...text, inherited: { tool: "F1", field: "objective" } }])
    ).toEqual([{ tool: "F1", field: "objective" }])
  })

  it("have the table a column is filled from", () => {
    expect(
      usesOf([
        {
          key: "loads",
          label: "Loads",
          type: "table",
          columns: [
            {
              ...text,
              inherited: { tool: "F1", field: "parts", column: "name" },
            },
          ],
        },
      ])
    ).toEqual([{ tool: "F1", field: "parts" }])
  })

  it("have the table whose rows a pick list offers, in a field and in a column", () => {
    expect(
      usesOf([
        {
          key: "part",
          label: "Part",
          type: "select",
          options: [],
          optionsFrom: { tool: "F1", field: "parts", column: "name" },
        },
        {
          key: "loads",
          label: "Loads",
          type: "table",
          columns: [
            {
              key: "source",
              label: "Source",
              type: "select",
              options: [],
              optionsFrom: [
                {
                  tool: "F2",
                  field: "needs",
                  column: "id",
                  describedBy: "statement",
                },
                {
                  tool: "F3",
                  field: "rules",
                  column: "id",
                  describedBy: "statement",
                },
              ],
            },
          ],
        },
      ])
    ).toEqual([
      { tool: "F1", field: "parts" },
      { tool: "F2", field: "needs" },
      { tool: "F3", field: "rules" },
    ])
  })

  it("have the rows a table follows, and the fields it copies from each record", () => {
    const table = {
      key: "loads",
      label: "Loads",
      type: "table",
      columns: [
        { key: "id", label: "ID", type: "text", systemFilled: true },
        { key: "weight", label: "Weight", type: "text", systemFilled: true },
        text,
      ],
    } as const

    expect(
      usesOf([
        {
          ...table,
          columns: [...table.columns],
          rowsFrom: { tool: "F1", field: "parts", keyedBy: "id" },
        },
      ])
    ).toEqual([{ tool: "F1", field: "parts" }])
    expect(
      usesOf([
        {
          ...table,
          columns: [...table.columns],
          rowsFrom: {
            tool: "F1",
            field: "raised",
            keyedBy: "id",
            records: true,
          },
        },
      ])
    ).toEqual([
      { tool: "F1", field: "raised" },
      { tool: "F1", field: "id" },
      { tool: "F1", field: "weight" },
    ])
  })

  it("have what a rule reads of another tool, each once", () => {
    expect(
      usesOf([
        {
          key: "loads",
          label: "Loads",
          type: "table",
          columns: [
            text,
            {
              key: "source",
              label: "Source",
              type: "select",
              options: [],
              optionsFrom: { tool: "F1", field: "parts", column: "name" },
            },
          ],
          fixedRows: [{ note: "One" }],
          covers: {
            column: "source",
            allOf: { tool: "F1", field: "parts", column: "name" },
            message: "Pick each part.",
          },
          notNeeded: [
            { row: 0, when: { tool: "F2", field: "outcome", is: "Skipped" } },
          ],
        },
        { ...text, inherited: { tool: "F1", field: "parts" } },
      ])
    ).toEqual([
      { tool: "F1", field: "parts" },
      { tool: "F2", field: "outcome" },
    ])
  })

  it("have an uploaded file it shows, and no tool it shows whole", () => {
    expect(
      usesOf([
        {
          key: "contract",
          label: "Contract",
          type: "pdfPreview",
          source: { upload: { tool: "F1", field: "signed" } },
        },
        {
          key: "brief",
          label: "Brief",
          type: "pdfPreview",
          source: { tool: "F2" },
        },
        {
          key: "documents",
          label: "Documents",
          type: "table",
          columns: [text, { key: "file", label: "File", type: "pdfPreview" }],
          fixedRows: [
            { note: "Drawing", file: "F3:drawing" },
            { note: "Brief", file: "F2" },
          ],
        },
      ])
    ).toEqual([
      { tool: "F1", field: "signed" },
      { tool: "F3", field: "drawing" },
    ])
  })

  it("have no text of a fixed row, whatever its columns are called", () => {
    expect(
      usesOf([
        {
          key: "steps",
          label: "Steps",
          type: "table",
          columns: [
            { ...text, key: "tool" },
            { ...text, key: "field" },
          ],
          fixedRows: [{ tool: "Lathe", field: "Workshop" }],
        },
      ])
    ).toEqual([])
  })
})
