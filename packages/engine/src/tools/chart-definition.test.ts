import { describe, expect, it } from "vitest"

import { defineApp } from "../app/app-definition"
import type { JsonObject } from "../db/schema"
import { testApp } from "../testing/test-app"

import { defineTool, type ToolInput } from "./define-tool"

defineApp(testApp)

type InputField = ToolInput["fields"][number]

const fields: InputField[] = [
  { key: "most", label: "Most", type: "number" },
  { key: "note", label: "Note", type: "text" },
  {
    key: "rows",
    label: "Rows",
    type: "table",
    columns: [
      { key: "sn", label: "SN", type: "text", numbered: true },
      { key: "name", label: "Name", type: "text" },
      { key: "from", label: "From", type: "date" },
      { key: "to", label: "To", type: "date" },
      { key: "count", label: "Count", type: "number" },
      { key: "price", label: "Price", type: "currency" },
      { key: "share", label: "Share", type: "percentage" },
      { key: "proof", label: "Proof", type: "fileLink" },
      {
        key: "amount",
        label: "Amount",
        type: "currency",
        systemFilled: true,
        computed: { times: "count", by: "price" },
      },
      {
        key: "days",
        label: "Days",
        type: "number",
        systemFilled: true,
        computed: { daysFrom: "from", to: "to" },
      },
      {
        key: "variance",
        label: "Variance",
        type: "text",
        systemFilled: true,
        computed: { difference: "count", less: "price" },
      },
    ],
  },
]

const define = (own: JsonObject) =>
  defineTool({
    id: "F1",
    name: "Test",
    workbook: "book1",
    fields: [
      ...fields,
      // SAFETY: defineTool checks it, and refuses a wrong one.
      {
        key: "chart",
        label: "Chart",
        type: "diagram",
        kind: "chart",
        from: { rows: "rows" },
        name: { column: "name" },
        series: [{ column: "count", as: "bars" }],
        ...own,
      } as InputField,
    ],
  })

const bars = (...columns: string[]) => ({
  series: columns.map((column) => ({ column, as: "bars" })),
})

const list = {
  from: {},
  worksFrom: ["rows"],
  name: { column: "option", label: "Option" },
  series: [{ column: "score", as: "line", label: "Score" }],
}

describe("a chart", () => {
  it.each<[string, JsonObject]>([
    ["numbers, amounts and percentages", bars("count", "price", "share")],
    ["what the app works out", bars("amount", "days")],
    ["points named by a number of the app", { name: { column: "sn" } }],
    ["a fixed limit", { limit: { name: "Most", number: 0, side: "atMost" } }],
    [
      "a limit from a column",
      { limit: { name: "Most", column: "price", side: "atLeast" } },
    ],
    [
      "a limit from a field",
      {
        from: { rows: "rows", limit: "most" },
        limit: { name: "Most", side: "atMost" },
      },
    ],
    ["a list the app works out", list],
  ])("may have %s", (_, own) => {
    expect(() => define(own)).not.toThrow()
  })

  it.each<[string, JsonObject, string]>([
    [
      "a table that does not exist",
      { from: { rows: "gone" } },
      'draws \\"gone\\", which is no table of the screen',
    ],
    [
      "a field that is no table",
      { from: { rows: "note" } },
      'draws \\"note\\", which is no table of the screen',
    ],
    [
      "a name from no column",
      { name: { column: "gone" } },
      'names its points by \\"gone\\", which is no column of the table',
    ],
    [
      "a name from a file",
      { name: { column: "proof" } },
      'names its points by \\"proof\\", which holds no text',
    ],
    [
      "a series from no column",
      bars("gone"),
      'reads \\"gone\\", which is no column of the table',
    ],
    [
      "a series of text",
      bars("count", "name"),
      "a column that holds no number",
    ],
    ["a series of row numbers", bars("sn"), "a column that holds no number"],
    [
      "a series of worked-out text",
      bars("variance"),
      "a column that holds no number",
    ],
    ["no series", bars(), "A chart draws at least one series"],
    [
      "four series",
      bars("count", "price", "share", "amount"),
      "A chart draws at most three series",
    ],
    [
      "a limit from no column",
      { limit: { name: "Most", column: "gone", side: "atMost" } },
      'reads \\"gone\\", which is no column of the table',
    ],
    [
      "a limit from a column of text",
      { limit: { name: "Most", column: "name", side: "atMost" } },
      "a column that holds no number",
    ],
    [
      "a limit from no field",
      {
        from: { rows: "rows", limit: "gone" },
        limit: { name: "Most", side: "atMost" },
      },
      'takes its limit from \\"gone\\", which is no field of the screen',
    ],
    [
      "a limit from a field of text",
      {
        from: { rows: "rows", limit: "note" },
        limit: { name: "Most", side: "atMost" },
      },
      'takes its limit from \\"note\\", a field that holds no number',
    ],
    [
      "a limit without its side",
      { limit: { name: "Most", number: 5 } },
      "A chart's limit says its side, atMost or atLeast",
    ],
    [
      "a limit from two places",
      { limit: { name: "Most", number: 5, column: "price", side: "atMost" } },
      "takes its limit from one of",
    ],
    [
      "a limit from nowhere",
      { limit: { name: "Most", side: "atMost" } },
      "takes its limit from one of",
    ],
    [
      "a limit field with no name and side",
      { from: { rows: "rows", limit: "most" } },
      "takes its limit from one of",
    ],
    [
      "neither a table nor a list",
      { from: {} },
      "is drawn from one of a table",
    ],
    [
      "both a table and a list",
      { worksFrom: ["rows"] },
      "is drawn from one of a table",
    ],
    [
      "a list from no field",
      { ...list, worksFrom: ["gone"] },
      'works from \\"gone\\", which is no field of the screen',
    ],
    [
      "a list with no labels",
      { ...list, name: { column: "option" } },
      "each series need a label",
    ],
  ])("is refused with %s", (_, own, message) => {
    expect(() => define(own)).toThrow(message)
  })

  it("is never required", () => {
    expect(() => define({ required: true })).toThrow("never required")
  })
})
