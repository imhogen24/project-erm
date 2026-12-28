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
  itemsFollow,
  rowsFollow,
  withItemIds,
  withoutGone,
  withRowIds,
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

  // Its rows are those of a table of its own record, as its items may be.
  const ofRecord: ItemGridField = {
    ...field,
    rowName: { one: "run", many: "runs" },
    rows: {
      from: {
        field: "runs",
        column: "id",
        shows: [{ key: "id", label: "Run" }],
      },
    },
  }

  it("follows the rows of a table of its record, and names them by their IDs", () => {
    const values = {
      layouts,
      runs: [{ id: "R1" }, { id: "R4" }, { note: "No ID yet" }],
      scores: { cells: { L1: { R1: { score: 2 } } } },
    }

    expect(gridSourcesOf(ofRecord, values).rows.map(({ id }) => id)).toEqual([
      "R1",
      "R4",
    ])
    expect(
      itemGridProblems(ofRecord, values).map(({ message }) => message)
    ).toEqual(["L1: fill in R4.", "L2: fill in R1 and R4."])
    expect([
      itemsFollow(ofRecord, "layouts"),
      itemsFollow(ofRecord, "runs"),
      rowsFollow(ofRecord, "runs"),
      rowsFollow(ofRecord, "layouts"),
      rowsFollow(field, "runs"),
    ]).toEqual([true, false, true, false, false])
  })

  it("moves no answer when a row gets its ID", () => {
    const value = itemGridOf({
      own: { "new:1": { note: "a" } },
      cells: { L1: { "new:1": { score: 1 }, R1: { score: 2 } } },
    })

    expect(
      withRowIds(value, (id) => (id === "new:1" ? "R2" : undefined))
    ).toEqual({
      own: { R2: { note: "a" } },
      cells: { L1: { R2: { score: 1 }, R1: { score: 2 } } },
    })
  })

  it("takes a minus only where the least number is below 0", () => {
    const signed = { min: -100, max: 5, decimals: 1 }

    expect(
      ["-", "-1", "-0.5", "-100", "3"].every((t) =>
        allowedNumberText(t, signed)
      )
    ).toBe(true)
    expect(
      ["--1", "1-", "-101", "-1.55", "6"].some((t) =>
        allowedNumberText(t, signed)
      )
    ).toBe(false)
    expect(allowedNumberText("-", { min: 0, max: 5, decimals: 1 })).toBe(false)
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

it("may leave a number out where a grid is not required", () => {
  const values = { layouts, scores: { own: {}, cells: {} } }

  expect(itemGridProblems(field, values)).toHaveLength(2)
  expect(itemGridProblems({ ...field, required: false }, values)).toEqual([])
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
