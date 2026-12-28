import { describe, expect, it } from "vitest"

import type { ItemGridField } from "../tools/define-tool"

import { itemGridSections } from "./item-grid-sections"

const field: ItemGridField = {
  key: "scores",
  label: "Scores",
  type: "itemGrid",
  required: true,
  itemsFrom: { field: "layouts", column: "id", describedBy: "name" },
  itemName: "layout",
  rowName: { one: "criterion", many: "criteria" },
  rows: { fixed: ["Safety"] },
  before: [
    { key: "weight", label: "Weight", type: "percentage", required: true },
  ],
  after: [{ key: "why", label: "Why", type: "text", required: false }],
  cells: [
    {
      key: "score",
      label: "Score",
      type: "number",
      min: 1,
      max: 5,
      decimals: 1,
    },
  ],
  foot: [
    { key: "total", label: "Total" },
    { key: "meaning", label: "Meaning", across: true },
  ],
}

describe("a grid with one cell for each item", () => {
  it("prints its last rows under every table of three items", () => {
    const ids = ["L1", "L2", "L3", "L4"]

    const each = <Held>(of: (id: string) => Held) =>
      Object.fromEntries(ids.map((id) => [id, of(id)]))

    const sections = itemGridSections(field, {
      layouts: ids.map((id) => ({ id, name: "" })),
      scores: {
        own: { "1": { weight: 100, why: "Law" } },
        cells: each(() => ({ "1": { score: 4 } })),
      },
      scoresWorked: {
        cells: {},
        foot: {
          total: {
            own: { weight: "100%" },
            items: each((id) => ({ score: `${id} total` })),
          },
          meaning: { items: each((id) => ({ across: `${id} good` })) },
        },
      },
    })

    expect(sections).toMatchObject([
      {
        columns: ["No.", "Criterion", "Weight", "L1", "L2", "L3", "Why"],
        rows: [
          ["1", "Safety", "100%", "4", "4", "4", "Law"],
          ["Total", "", "100%", "L1 total", "L2 total", "L3 total", ""],
          ["Meaning", "", "", "L1 good", "L2 good", "L3 good", ""],
        ],
      },
      {
        columns: ["No.", "Criterion", "Weight", "L4", "Why"],
        rows: [
          ["1", "Safety", "100%", "4", "Law"],
          ["Total", "", "100%", "L4 total", ""],
          ["Meaning", "", "", "L4 good", ""],
        ],
      },
    ])
  })
})

describe("a column of the rows that the app works out", () => {
  it("prints what is worked out, and never an answer that was sent", () => {
    const [table] = itemGridSections(
      {
        ...field,
        before: [
          { key: "weight", label: "Weight", type: "worked", required: false },
        ],
        after: [],
        foot: [],
      },
      {
        layouts: [{ id: "L1", name: "Long" }],
        scores: {
          own: { "1": { weight: "90%" } },
          cells: { L1: { "1": { score: 4 } } },
        },
        scoresWorked: {
          own: { "1": { weight: "25.0%" } },
          cells: {},
          foot: {},
        },
      }
    )

    expect(table).toMatchObject({
      columns: ["No.", "Criterion", "Weight", "L1 Long"],
      rows: [["1", "Safety", "25.0%", "4"]],
    })
  })
})
