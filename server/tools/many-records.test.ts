import { describe, expect, it } from "vitest"

import { defineTool, type ToolInput } from "./define-tool"

const from = { tool: "D7.2", field: "categories", column: "category" }

const kept = {
  key: "category",
  label: "Category",
  type: "text",
  systemFilled: true,
} as const

const parts = [
  {
    tool: "D7.1",
    field: "rawMaterials",
    column: "partNumber",
    describedBy: "description",
  },
]

type Column = Extract<
  ToolInput["fields"][number],
  { type: "table" }
>["columns"][number]

// A table whose Quantity starts from the row `source` picks.
function items(source: Column): ToolInput["fields"][number] {
  return {
    key: "items",
    label: "Items",
    type: "table",
    columns: [
      source,
      {
        key: "quantity",
        label: "Quantity",
        type: "number",
        startsFrom: { column: "part", take: { picked: ["quantity"] } },
      },
    ],
  }
}

describe("a tool of many records", () => {
  it("keeps the row each record is raised for in a system text", () => {
    const tool = defineTool({
      id: "D7.3",
      name: "RFQ",
      workbook: "wb07",
      manyRecords: {
        noun: "RFQ",
        field: "category",
        from,
        listed: ["category"],
      },
      fields: [kept],
    })

    expect(tool.manyRecords?.noun).toBe("RFQ")
  })

  it("refuses a kept row the writer could type, or a listed field it lacks", () => {
    expect(() =>
      defineTool({
        id: "D7.3",
        name: "RFQ",
        workbook: "wb07",
        manyRecords: { noun: "RFQ", field: "category", from, listed: ["x"] },
        fields: [{ ...kept, systemFilled: false }],
      })
    ).toThrow(/not a system-filled text|x is not a field/)
  })
})

describe("a cell started from the row picked", () => {
  it("reads a select of other tools' rows", () => {
    expect(() =>
      defineTool({
        id: "D7.3",
        name: "RFQ",
        workbook: "wb07",
        fields: [
          items({
            key: "part",
            label: "Part",
            type: "select",
            options: [],
            optionsFrom: parts,
          }),
        ],
      })
    ).not.toThrow()
  })

  it("refuses a source that is not such a select", () => {
    expect(() =>
      defineTool({
        id: "D7.3",
        name: "RFQ",
        workbook: "wb07",
        fields: [items({ key: "part", label: "Part", type: "text" })],
      })
    ).toThrow(/picked start/)
  })
})
