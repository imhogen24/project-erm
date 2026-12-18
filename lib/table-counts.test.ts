import { describe, expect, it } from "vitest"

import type { JsonValue } from "@/db/schema"

import { rowCount, rowsWith } from "./table-counts"

describe("table counts", () => {
  it("counts rows, and rows holding one option", () => {
    const table: JsonValue = [{ status: "Pending" }, { status: "Done" }, {}]

    expect(rowCount(table)).toBe(3)
    expect(rowsWith(table, "status", "Pending")).toBe(1)
  })

  it("leaves out anything that is not a row", () => {
    expect(rowCount([1, "x", null, [], { status: "Pending" }])).toBe(1)
    expect(rowCount(undefined)).toBe(0)
    expect(rowCount("not a table")).toBe(0)
  })
})
