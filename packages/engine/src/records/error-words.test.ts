import { describe, expect, it } from "vitest"

import "../testing/test-app"

import type { JsonObject } from "../db/schema"
import { defineTool } from "../tools/define-tool"

import { rowNamesOf, wordsOfErrors } from "./error-words"

const rowsOfText = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `DS-00${index + 1}` }))

const tool = defineTool({
  id: "99-W1",
  name: "Words",
  workbook: "99",
  tier: "both",
  fields: [
    { key: "problem", label: "Problem Statement", type: "longText" },
    {
      key: "specs",
      label: "Master design specification",
      type: "table",
      columns: [
        {
          key: "id",
          label: "Spec ID",
          type: "text",
          numbered: { prefix: "DS-", digits: 3, keptIn: "lastSpec" },
        },
        { key: "unit", label: "Unit", type: "text", required: true },
      ],
    },
    {
      key: "lastSpec",
      label: "Last spec",
      type: "number",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "people",
      label: "Stakeholder analysis",
      type: "table",
      fixedRows: [{ who: "1. End user" }, { who: "2. Buyer / Sponsor" }],
      columns: [
        { key: "who", label: "Class", type: "text" },
        { key: "priority", label: "Priority", type: "text", required: true },
      ],
    },
    {
      key: "sections",
      label: "Sections",
      type: "table",
      rowName: { column: "heading", fallback: "Section" },
      columns: [
        { key: "heading", label: "Heading", type: "text" },
        { key: "body", label: "Text", type: "longText", required: true },
      ],
    },
    {
      key: "loose",
      label: "Notes of the visit",
      type: "table",
      layout: "cards",
      columns: [
        {
          key: "kind",
          label: "Kind",
          type: "select",
          options: ["Stress", "Speed"],
        },
        {
          key: "limit",
          label: "Limit",
          type: "number",
          labelWhen: [{ column: "kind", is: { Stress: "Allowable (MPa)" } }],
        },
      ],
    },
    { key: "sketch", label: "Concept sketch", type: "drawing", required: true },
    {
      key: "scores",
      label: "Pugh matrix",
      type: "itemGrid",
      itemsFrom: { field: "specs", column: "id", describedBy: "unit" },
      itemName: "concept",
      rowName: { one: "criterion", many: "criteria" },
      rows: { fixed: ["Safe", "Cheap"] },
      before: [{ key: "weight", label: "Weight", type: "percentage" }],
      cells: [
        {
          key: "score",
          label: "Score",
          type: "number",
          min: 1,
          max: 5,
          decimals: 0,
        },
      ],
    },
  ],
})

const values: JsonObject = {
  specs: rowsOfText(4),
  people: [{}, {}],
  sections: [{ heading: "Method" }, {}],
  loose: [{}, {}, { kind: "Stress" }, { kind: "Speed" }],
}

const words = (field: string, row?: number, column?: string) =>
  wordsOfErrors(tool.fields, values, [
    { field, row, column, message: "Required" },
  ])[0]

describe("the name of an answer", () => {
  it.each<[string, [string, number?, string?], string]>([
    ["a field of its own", ["problem"], "Problem Statement"],
    [
      "a cell in a row with an ID",
      ["specs", 3, "unit"],
      "Master design specification, DS-004, Unit",
    ],
    [
      "a cell in a fixed row",
      ["people", 1, "priority"],
      "Stakeholder analysis, 2. Buyer / Sponsor, Priority",
    ],
    [
      "a cell in a row the table names",
      ["sections", 0, "body"],
      "Sections, Method, Text",
    ],
    [
      "a cell in such a row with no name yet",
      ["sections", 1, "body"],
      "Sections, Section 2, Text",
    ],
    [
      "a cell in a row that has no name, by the label its choice gives it",
      ["loose", 2, "limit"],
      "Notes of the visit, Row 3, Allowable (MPa)",
    ],
    [
      "the same cell with the column's own label",
      ["loose", 3, "limit"],
      "Notes of the visit, Row 4, Limit",
    ],
    ["a table with too few rows", ["specs"], "Master design specification"],
    ["a canvas without a drawing", ["sketch"], "Concept sketch"],
    [
      "a row's own cell of a grid",
      ["scores", 1, "weight"],
      "Pugh matrix, Cheap, Weight",
    ],
    [
      "an item's cell of a grid",
      ["scores", 0, "DS-002 score"],
      "Pugh matrix, Safe, DS-002 Score",
    ],
    ["all of an item", ["scores", undefined, "DS-002"], "Pugh matrix, DS-002"],
    ["a field the definition does not have", ["gone"], "gone"],
  ])("%s", (_case, [field, row, column], expected) => {
    expect(words(field, row, column)).toBe(expected)
  })

  it("names a row with an empty ID by its place", () => {
    const specs = tool.fields.find(({ key }) => key === "specs")!

    expect(rowNamesOf(specs, [{ id: "DS-001" }, { id: "" }, {}])).toEqual([
      "DS-001",
      "Row 2",
      "Row 3",
    ])
  })

  it("reads and names the rows of a field once for all of its errors", () => {
    let reads = 0

    const specs = Array.from({ length: 3000 }, (_, index) => ({
      get id() {
        reads += 1

        return `DS-${index + 1}`
      },
    }))

    const named = (count: number) => {
      reads = 0

      const errors = specs.slice(0, count).map((_, row) => ({
        field: "specs",
        row,
        column: "unit",
        message: "Required",
      }))

      const words = wordsOfErrors(tool.fields, { specs }, errors)

      return { words, reads }
    }

    const one = named(1)
    const all = named(3000)

    expect(one.reads).toBeGreaterThan(0)
    expect(all.reads).toBe(one.reads)
    expect(all.words[2999]).toBe("Master design specification, DS-3000, Unit")
  })
})
