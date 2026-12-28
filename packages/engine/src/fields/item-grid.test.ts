import { describe, expect, it } from "vitest"

import type { ItemGridField } from "../tools/define-tool"

import {
  allowedNumberText,
  gridSourcesOf,
  isGridWorkedOut,
  itemGridOf,
  itemGridProblems,
  itemGridToSave,
  itemGridWorkedOf,
  withItemIds,
  withoutGone,
} from "./item-grid"

const field: ItemGridField = {
  key: "scores",
  label: "Scores",
  type: "itemGrid",
  required: true,
  itemsFrom: { field: "layouts", column: "id", describedBy: "name" },
  itemName: "layout",
  rowName: { one: "criterion", many: "criteria" },
  rows: { added: { least: 2 } },
  before: [],
  after: [],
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
  foot: [],
}

const layouts = [
  { id: "L1", name: "Long" },
  { id: "L2", name: "Wide" },
]

describe("an item grid", () => {
  it("leaves out what holds no answer, and saves nothing for an untouched one", () => {
    const value = itemGridOf({
      rows: ["1", "2"],
      own: { "1": { note: "" } },
      cells: { L1: { "1": { score: null }, "2": {} }, L2: "wrong" },
    })

    expect(value).toEqual({ rows: ["1", "2"], own: {}, cells: {} })
    expect(itemGridToSave(field, value)).toBeUndefined()
    // Every row removed is something to save.
    expect(itemGridToSave(field, { ...value, rows: [] })).toEqual({
      rows: [],
      own: {},
      cells: {},
    })
  })

  it("follows the items of its record and the rows people added", () => {
    const { items, rows } = gridSourcesOf(field, {
      layouts: [...layouts, { name: "No ID yet" }],
      scores: { rows: ["2", "x"] },
    })

    expect(items).toEqual(layouts)
    expect(rows.map(({ id }) => id)).toEqual(["2", "x"])
    expect(gridSourcesOf(field, {}).rows.map(({ id }) => id)).toEqual([
      "1",
      "2",
    ])
  })

  it("moves no answer when an item or a row goes or gets its ID", () => {
    const value = itemGridOf({
      own: { "1": { note: "a" }, "2": { note: "b" } },
      cells: {
        "new:1": { "1": { score: 1 }, "2": { score: 2 } },
        L2: { "2": { score: 3 } },
      },
    })

    expect(
      withItemIds(value, (id) => (id === "new:1" ? "L3" : undefined)).cells
    ).toEqual({ L3: value.cells["new:1"], L2: value.cells.L2 })
    expect(withoutGone(value, { items: ["L2"], rows: ["2"] })).toEqual({
      own: { "2": { note: "b" } },
      cells: { L2: { "2": { score: 3 } } },
    })
  })

  it("says which rows an item is not scored in", () => {
    const problems = itemGridProblems(field, {
      layouts,
      scores: { cells: { L1: { "1": { score: 2 }, "2": { score: 3 } } } },
    })

    expect(problems).toEqual([
      { field: "scores", column: "L2", message: "L2: score criteria 1 and 2." },
    ])
    expect(itemGridProblems(field, {})).toEqual([
      { field: "scores", message: "Required" },
    ])
  })

  it("takes no number that can never reach its range", () => {
    const [from1, from0] = [
      { min: 1, max: 5, decimals: 1 },
      { min: 0, max: 1, decimals: 2 },
    ]

    expect(
      ["", "4", "4.", "4.8"].every((t) => allowedNumberText(t, from1))
    ).toBe(true)
    expect(
      ["0", "0.5", ".", "6", "4.85", "-1", "a"].some((t) =>
        allowedNumberText(t, from1)
      )
    ).toBe(false)
    expect(
      ["0", "0.", ".5", "0.85", "1"].every((t) => allowedNumberText(t, from0))
    ).toBe(true)
    expect(allowedNumberText("1.2", from0)).toBe(false)
  })
})

describe("a grid the app works out", () => {
  const workedField: Pick<ItemGridField, "cells"> = {
    cells: [{ key: "score", label: "Score", type: "worked" }],
  }

  const held = (score: string) => ({
    own: { "1": { weight: "25.0%" } },
    cells: { L1: { "1": { score } } },
    foot: {},
  })

  it("keeps the rows' own columns beside the cells", () => {
    expect(itemGridWorkedOf(held("4.51")).own).toEqual({
      "1": { weight: "25.0%" },
    })
    // Those of a grid without such a column are as before.
    expect(itemGridWorkedOf({ cells: {}, foot: {} }).own).toBeUndefined()
  })

  it("is worked out once a cell has a result, and not with only a weight", () => {
    expect(isGridWorkedOut(workedField, held("4.51"))).toBe(true)
    expect(isGridWorkedOut(workedField, held("-"))).toBe(false)
    expect(isGridWorkedOut(workedField, undefined)).toBe(false)
  })

  it("is never one that people answer", () => {
    expect(isGridWorkedOut(field, held("4.51"))).toBe(false)
  })
})
