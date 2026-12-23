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
