import { describe, expect, it } from "vitest"

import { tableProblems } from "../fields/own-rows"
import { sectionsOf } from "../pdf/record-document"
import { defineTool } from "../tools/define-tool"
import { brokenIdPicks } from "../tools/registry"

const keptSource = defineTool({
  id: "SRC-1",
  name: "Units",
  workbook: "wb01",
  fields: [
    {
      key: "units",
      label: "Units",
      type: "table",
      columns: [
        {
          key: "id",
          label: "Unit ID",
          type: "text",
          numbered: { prefix: "UOP-", digits: 2, keptIn: "lastUnit" },
        },
        { key: "name", label: "Name", type: "text", required: true },
      ],
    },
    {
      key: "lastUnit",
      label: "Last",
      type: "number",
      systemFilled: true,
      hidden: true,
    },
  ],
})

const unkeptSource = defineTool({
  id: "SRC-2",
  name: "Plain rows",
  workbook: "wb01",
  fields: [
    {
      key: "units",
      label: "Units",
      type: "table",
      columns: [
        { key: "id", label: "Unit ID", type: "text", numbered: true },
        { key: "name", label: "Name", type: "text", required: true },
      ],
    },
  ],
})

const picker = (sourceTool: string) =>
  defineTool({
    id: `PICK-${sourceTool}`,
    name: "Streams",
    workbook: "wb01",
    fields: [
      {
        key: "streams",
        label: "Streams",
        type: "table",
        columns: [
          {
            key: "boundary",
            label: "Boundary",
            type: "select",
            options: ["Plant IN", "Internal"],
            required: true,
          },
          {
            key: "fromUnit",
            label: "From Unit",
            type: "select",
            options: [],
            optionsFrom: [
              {
                tool: sourceTool,
                field: "units",
                column: "id",
                describedBy: "name",
              },
            ],
            storesId: true,
            usedWhen: { column: "boundary", is: ["Internal"] },
          },
        ],
      },
    ],
  })

describe("storesId single pick from another screen", () => {
  it("allows storesId only for a single pick from another screen's described rows", () => {
    expect(() => picker("SRC-1")).not.toThrow()

    expect(() =>
      defineTool({
        id: "BAD-1",
        name: "Bad multiple",
        workbook: "wb01",
        fields: [
          {
            key: "rows",
            label: "Rows",
            type: "table",
            columns: [
              {
                key: "pick",
                label: "Pick",
                type: "select",
                multiple: true,
                options: [],
                optionsFrom: [
                  {
                    tool: "SRC-1",
                    field: "units",
                    column: "id",
                    describedBy: "name",
                  },
                ],
                storesId: true,
              },
            ],
          },
        ],
      })
    ).toThrow()

    expect(() =>
      defineTool({
        id: "BAD-2",
        name: "Bad no optionsFrom",
        workbook: "wb01",
        fields: [
          {
            key: "rows",
            label: "Rows",
            type: "table",
            columns: [
              {
                key: "pick",
                label: "Pick",
                type: "select",
                options: ["A", "B"],
                storesId: true,
              },
            ],
          },
        ],
      })
    ).toThrow()
  })

  it("checks that the source table keeps its IDs", () => {
    expect(brokenIdPicks([keptSource, picker("SRC-1")])).toEqual([])
    expect(brokenIdPicks([unkeptSource, picker("SRC-2")])).toEqual([
      "PICK-SRC-2.streams.fromUnit picks IDs from SRC-2.units.id, which does not keep its IDs",
    ])
  })

  it("flags a removed ID in tableProblems and ignores unused usedWhen cells", () => {
    const tool = picker("SRC-1")

    const withOptions = {
      ...tool,
      fields: tool.fields.map((field) =>
        field.type === "table"
          ? {
              ...field,
              columns: field.columns.map((column) =>
                column.key === "fromUnit"
                  ? { ...column, options: ["UOP-01: Drum Washer"] }
                  : column
              ),
            }
          : field
      ),
    }

    expect(
      tableProblems(withOptions.fields, {
        streams: [
          { boundary: "Internal", fromUnit: "UOP-01" },
          { boundary: "Internal", fromUnit: "UOP-02" },
          { boundary: "Plant IN", fromUnit: "UOP-02" },
        ],
      })
    ).toEqual([
      {
        field: "streams",
        row: 1,
        column: "fromUnit",
        message: "UOP-02 is not one of the options",
      },
    ])
  })

  it("prints the full ID and name in the PDF", () => {
    const tool = picker("SRC-1")

    const withOptions = {
      ...tool,
      fields: tool.fields.map((field) =>
        field.type === "table"
          ? {
              ...field,
              columns: field.columns.map((column) =>
                column.key === "fromUnit"
                  ? { ...column, options: ["UOP-01: Drum Washer"] }
                  : column
              ),
            }
          : field
      ),
    }

    const sections = sectionsOf(
      withOptions,
      {
        streams: [
          { boundary: "Internal", fromUnit: "UOP-01" },
          { boundary: "Plant IN", fromUnit: "" },
        ],
      },
      new Map()
    )

    const table = sections.find((section) => section.kind === "table")

    expect(table?.kind === "table" && table.rows).toEqual([
      ["Internal", "UOP-01: Drum Washer"],
      ["Plant IN", "-"],
    ])
  })

  it("allows compactReadOnly only on a systemFilled, readOnly table", () => {
    expect(() =>
      defineTool({
        id: "COMPACT-OK",
        name: "Compact table",
        workbook: "wb01",
        fields: [
          {
            key: "summary",
            label: "Summary",
            type: "table",
            systemFilled: true,
            readOnly: true,
            compactReadOnly: true,
            columns: [{ key: "item", label: "Item", type: "text" }],
          },
        ],
      })
    ).not.toThrow()

    expect(() =>
      defineTool({
        id: "COMPACT-BAD-1",
        name: "Not readOnly",
        workbook: "wb01",
        fields: [
          {
            key: "summary",
            label: "Summary",
            type: "table",
            systemFilled: true,
            compactReadOnly: true,
            columns: [{ key: "item", label: "Item", type: "text" }],
          },
        ],
      })
    ).toThrow()

    expect(() =>
      defineTool({
        id: "COMPACT-BAD-2",
        name: "Not systemFilled",
        workbook: "wb01",
        fields: [
          {
            key: "summary",
            label: "Summary",
            type: "table",
            readOnly: true,
            compactReadOnly: true,
            columns: [{ key: "item", label: "Item", type: "text" }],
          },
        ],
      })
    ).toThrow()
  })
})
