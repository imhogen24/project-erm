import type { Column } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import { readOnlyLayout, tableLayout } from "./column-widths"

const columns: Column[] = [
  { key: "section", label: "Section", type: "text" },
  { key: "outcome", label: "Outcome", type: "longText" },
  { key: "target", label: "Target", type: "longText" },
  { key: "source", label: "Source", type: "text" },
  { key: "owner", label: "Owner", type: "text" },
  {
    key: "status",
    label: "Status",
    type: "select",
    options: ["Passed", "Failed"],
  },
]

const rows = [
  {
    section: "Objectives & Research Questions",
    source: "P1.3",
    owner: "DE / AN",
  },
]

const remOf = (width: string) => Number(width.replace("rem", ""))

describe("a table that is only read", () => {
  it("fits beside the menu on a laptop, which one to type in does not", () => {
    // The box of a sheet in a window 1280px wide.
    const box = 52

    expect(remOf(readOnlyLayout(columns, rows).least)).toBeLessThan(box)
    expect(remOf(tableLayout(columns, rows).least)).toBeGreaterThan(box)
  })

  it("keeps room for the longest word, the header and a short value whole", () => {
    const [column] = columns

    const least = (value: string) =>
      remOf(readOnlyLayout([column!], [{ section: value }]).least)

    expect(least("Thermogravimetric analysis of mash")).toBeGreaterThan(
      least("Lab test of the mash, twice")
    )
    expect(least("PL / DE")).toBeGreaterThanOrEqual(7 * 0.56)
    expect(least("")).toBeGreaterThanOrEqual("Section".length * 0.55)
  })
})

it("a time to type in has room for its icon and AM or PM, and one the app fills stays narrow", () => {
  const time: Column = { key: "time", label: "Time", type: "time" }

  const widthOf = (column: Column) => remOf(tableLayout([column]).least)

  expect(widthOf(time)).toBe(11)
  expect(widthOf({ ...time, systemFilled: true })).toBe(7)
})

it("a short text the app works out is as narrow as a number", () => {
  const share: Column = {
    key: "share",
    label: "OEE (%)",
    type: "text",
    systemFilled: true,
  }

  const widthOf = (column: Column) => remOf(tableLayout([column]).least)

  expect(widthOf({ ...share, isShort: true })).toBe(
    widthOf({ key: "share", label: "OEE (%)", type: "number" })
  )
  expect(widthOf({ ...share, isShort: true })).toBeLessThan(widthOf(share))
})
