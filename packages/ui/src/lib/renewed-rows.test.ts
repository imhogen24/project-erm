import type { FormValues } from "@imhogen/engine/fields/values"
import type { ItemGridField } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import {
  learnIds,
  savedIdsIn,
  withNewRows,
  withOtherIds,
  withRenewed,
  type KeptParts,
} from "./kept-rows"

const parts: KeptParts = {
  kept: [
    { table: "rows", column: "id", prefix: "LP-", digits: 3, keptIn: "last" },
  ],
  grids: [],
  picks: [{ table: "cases", column: "of", of: ["rows"], isMultiple: true }],
}

const saved = savedIdsIn(parts.kept, { rows: [{ id: "LP-001" }] })

describe("a row that a save removed and an undo brought back", () => {
  const values: FormValues = {
    rows: [{ id: "LP-001" }, { id: "LP-002", text: "b" }],
    cases: [{ of: "LP-001, LP-002" }],
  }

  const asked = withNewRows(parts, values, saved, new Map())

  it("goes as a new row, with its picks, and the others as they were", () => {
    const standIn = asked.standIns.get("LP-002")!

    expect(standIn).toMatch(/^new:/)
    expect([...asked.standIns.keys()]).toEqual(["LP-002"])
    expect(asked.values).toEqual({
      rows: [{ id: "LP-001" }, { id: standIn, text: "b" }],
      cases: [{ of: `LP-001, ${standIn}` }],
    })
  })

  it("leads to its new ID from then on, wherever its old one is held", () => {
    const given = withRenewed(
      learnIds(
        parts.kept,
        asked.values,
        { rows: ["LP-001", "LP-003"] },
        new Map([["new:0", "LP-002"]])
      ),
      asked.standIns
    )

    expect(given.get("LP-002")).toBe("LP-003")
    // Also from the stand-in it had when it was first added.
    expect(given.get("new:0")).toBe("LP-003")
    expect(withOtherIds(parts, values, (id) => given.get(id))).toEqual({
      rows: [{ id: "LP-001" }, { id: "LP-003", text: "b" }],
      cases: [{ of: "LP-001, LP-003" }],
    })
  })
})

it("rows the server has, and rows it never had, go as they are", () => {
  const values: FormValues = { rows: [{ id: "LP-001" }, { id: "new:9" }] }

  expect(withNewRows(parts, values, saved, new Map())).toEqual({
    values,
    standIns: new Map(),
  })
  // One whose ID is known by now is no stand-in any more.
  expect(
    withNewRows(
      parts,
      values,
      { rows: ["LP-001", "LP-002"] },
      new Map([["new:9", "LP-002"]])
    ).values
  ).toEqual({ rows: [{ id: "LP-001" }, { id: "LP-002" }] })
})

it("the answers of a grid follow the row they are of", () => {
  // SAFETY: only what names the rows is read here.
  const grid = {
    key: "grid",
    itemsFrom: { field: "rows", column: "id", describedBy: "text" },
    rows: { fixed: ["One"] },
  } as ItemGridField

  const cells = (id: string) => ({
    own: {},
    cells: { [id]: { "1": { score: 1 } } },
  })

  expect(
    withOtherIds(
      { ...parts, grids: [grid] },
      { rows: [{ id: "new:1" }], grid: cells("new:1") },
      (id) => (id === "new:1" ? "LP-009" : undefined)
    )
  ).toEqual({ rows: [{ id: "LP-009" }], grid: cells("LP-009") })
})

it("an answer that names no row is the very same one", () => {
  const values = { rows: [{ id: "LP-001" }], other: ["a"] }
  const next = withOtherIds(parts, values, () => undefined)

  expect(next.rows).toBe(values.rows)
  expect(next.other).toBe(values.other)
})
