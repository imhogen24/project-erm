import { expect, it } from "vitest"

import "../testing/test-app"

import type { TableField } from "../tools/define-tool"

import { repeatedRows, repeatedValues } from "./own-rows"
import { goneRowPicks, rowPickCheck } from "./row-options"

// A table as long as a loaded file makes it. Each of these once read all of it for each
// row, which held up the server for minutes.

const COUNT = 20_000

const steps: TableField = {
  key: "steps",
  label: "Steps",
  type: "table",
  required: false,
  columns: [
    {
      key: "id",
      label: "ID",
      type: "text",
      numbered: { prefix: "S-", digits: 2, keptIn: "last" },
    },
    { key: "name", label: "Name", type: "text", unique: true },
    {
      key: "after",
      label: "After",
      type: "select",
      options: ["Start"],
      optionsFromKeptRows: { describedBy: "name" },
    },
  ],
}

const rowsOf = (after: (index: number) => string, name = "Step") =>
  Array.from({ length: COUNT }, (_, index) => ({
    id: `S-${index}`,
    name: `${name} ${index}`,
    after: after(index),
  }))

it("finds the picks that name no other row of a long table", () => {
  const rows = rowsOf((index) => {
    if (index === 0) return "Start"

    if (index === 5) return "S-5"

    return index === 6 ? "S-gone" : `S-${index - 1}`
  })

  expect(goneRowPicks(steps.columns, rows)).toEqual([
    { row: 5, column: "after", pick: "S-5" },
    { row: 6, column: "after", pick: "S-gone" },
  ])
}, 10_000)

it("finds the rows of a long table that all say the same", () => {
  const rows = rowsOf(() => "").map((row) => ({ ...row, name: "Peel" }))

  expect(repeatedRows(steps, rows).size).toBe(COUNT)
  expect(
    repeatedRows(
      steps,
      rowsOf(() => "")
    ).size
  ).toBe(0)
}, 10_000)

it("names the same rows as the problems do", () => {
  const rows = [{ name: "Peel" }, { name: "Cut" }, { name: " peel " }]

  expect([...repeatedRows(steps, rows)]).toEqual(
    repeatedValues(steps, rows).map(({ row }) => row)
  )
})

it("checks the picks of a row by its place in a long table", () => {
  const before: TableField["columns"][number] = {
    key: "before",
    label: "Before",
    type: "select",
    options: ["None"],
    optionsFromRows: { prefix: "Task " },
  }

  const isPick = rowPickCheck(before, COUNT)

  const wrong = Array.from({ length: COUNT }, (_, index) => index).filter(
    (index) => !isPick(`Task ${index === 7 ? 8 : 1}`, index)
  )

  // Each names itself: the first row by its place, and the eighth.
  expect(wrong).toEqual([0, 7])
  expect(isPick("None", 0)).toBe(true)
  expect(isPick(`Task ${COUNT + 1}`, 0)).toBe(false)
  expect(isPick("Task 01", 3)).toBe(false)
}, 10_000)
