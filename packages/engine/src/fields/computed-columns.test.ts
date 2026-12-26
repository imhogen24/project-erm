import { describe, expect, it } from "vitest"

import "../testing/test-app"

import { defineTool, type Field } from "../tools/define-tool"

import { computedCells } from "./computed-columns"

// A table whose Total is the quantity times the unit price, in `currency`.
function lines(currency?: string): readonly Field[] {
  return defineTool({
    id: "F9",
    name: "Lines",
    workbook: "book1",
    fields: [
      {
        key: "lines",
        label: "Lines",
        type: "table",
        columns: [
          { key: "quantity", label: "Quantity", type: "number" },
          { key: "unitPrice", label: "Unit Price", type: "currency" },
          {
            key: "total",
            label: "Total",
            type: "currency",
            systemFilled: true,
            computed: {
              times: "quantity",
              by: "unitPrice",
              ...(currency && { currency }),
            },
          },
        ],
      },
    ],
  }).fields
}

const values = { lines: [{ quantity: "4", unitPrice: "9440" }] }

describe("an amount column", () => {
  it("shows its currency code before the amount", () => {
    expect(computedCells(lines("GHS"), values)).toEqual({
      lines: [{ quantity: "4", unitPrice: "9440", total: "GHS 37,760.00" }],
    })
  })

  it("shows the amount alone without a currency", () => {
    expect(computedCells(lines(), values)).toEqual({
      lines: [{ quantity: "4", unitPrice: "9440", total: "37,760.00" }],
    })
  })

  it("stores the number", () => {
    expect(computedCells(lines("GHS"), values, "stored")).toEqual({
      lines: [{ quantity: "4", unitPrice: "9440", total: 37760 }],
    })
  })
})

type Computed = Extract<Field, { type: "table" }>["columns"][number]["computed"]

// A table with two number columns and two texts to work from.
const worked =
  (computed: Computed, type: "text" | "number" = "text") =>
  () =>
    defineTool({
      id: "F9",
      name: "Rows",
      workbook: "book1",
      fields: [
        {
          key: "rows",
          label: "Rows",
          type: "table",
          columns: [
            { key: "first", label: "First", type: "number" },
            { key: "last", label: "Last", type: "number" },
            { key: "note", label: "Note", type: "longText" },
            { key: "file", label: "File", type: "fileLink" },
            { key: "out", label: "Out", type, systemFilled: true, computed },
          ],
        },
      ],
    }).fields

describe("whether a row is filled in", () => {
  const rule = { rowFilled: ["first", "note"], says: "Yes", otherwise: "No" }

  it.each([
    [{ first: 1, note: "Cut" }, "Yes"],
    [{ first: "1", note: "Cut", last: "" }, "Yes"],
    [{ first: 0, note: "Cut" }, "Yes"],
    [{ first: 1, note: "  " }, "No"],
    [{ first: null, note: "Cut" }, "No"],
    [{}, "No"],
  ])("%j says %s", (row, out) => {
    expect(computedCells(worked(rule)(), { rows: [row] })).toEqual({
      rows: [{ ...row, out }],
    })
  })

  it("reads only columns that hold one value, and says two things", () => {
    expect(worked({ ...rule, rowFilled: ["nothing"] })).toThrow("A row check")
    expect(worked({ ...rule, rowFilled: ["file"] })).toThrow("A row check")
    expect(worked({ ...rule, otherwise: "Yes" })).toThrow("A row check")
  })
})

describe("a count from one number to another", () => {
  const rule = { countedFrom: "first", to: "last" }

  it.each([
    [{ first: 1, last: 2 }, "2", 2],
    [{ first: "12", last: "16" }, "5", 5],
    [{ first: 3, last: 3 }, "1", 1],
    [{ first: 1 }, "", null],
    [{ first: "", last: 4 }, "", null],
    [{ first: 5, last: 4 }, "", null],
  ])("%j shows %j", (row, shown, stored) => {
    const fields = worked(rule, "number")()

    expect(computedCells(fields, { rows: [row] })).toEqual({
      rows: [{ ...row, out: shown }],
    })
    expect(computedCells(fields, { rows: [row] }, "stored")).toEqual({
      rows: [{ ...row, out: stored }],
    })
  })

  it("is a number between two number columns", () => {
    expect(worked(rule)).toThrow("A count")
    expect(worked({ ...rule, to: "note" }, "number")).toThrow("A count")
  })
})
