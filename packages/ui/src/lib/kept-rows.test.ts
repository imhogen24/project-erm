import type { KeptColumn } from "@imhogen/engine/fields/kept-ids"
import type { FormValues } from "@imhogen/engine/fields/values"
import type { ItemGridField } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import { learnIds, withKnownIds } from "./kept-rows"

const kept: KeptColumn[] = [
  { table: "rows", column: "id", prefix: "LP-", digits: 3, keptIn: "last" },
]

describe("a row added on the screen", () => {
  const sent: FormValues = {
    rows: [{ id: "LP-001" }, { id: "new:1" }, { id: "new:2", text: "b" }],
    other: "text",
  }

  it("goes to the server with its stand-in, and everything else as it is", () => {
    expect(withKnownIds(kept, sent, new Map())).toEqual(sent)
    expect(withKnownIds(kept, { other: "text" }, new Map())).toEqual({
      other: "text",
    })
  })

  it("takes the ID its save gave it, also when others were removed meanwhile", () => {
    const given = learnIds(
      kept,
      sent,
      { rows: ["LP-001", "LP-013", "LP-014"] },
      new Map()
    )

    expect([...given]).toEqual([
      ["new:1", "LP-013"],
      ["new:2", "LP-014"],
    ])

    // The first new row was removed, and one was added, while the save went.
    expect(
      withKnownIds(
        kept,
        { rows: [{ id: "new:2", text: "b" }, { id: "new:3" }] },
        given
      )
    ).toEqual({ rows: [{ id: "LP-014", text: "b" }, { id: "new:3" }] })
  })

  it("takes a pick of it along once its ID is known, and sends the stand-in until then", () => {
    const picks = [{ table: "cases", column: "of", of: ["rows"] }]
    const cases = [{ of: "new:1" }, { of: "LP-001" }]

    expect(
      withKnownIds(kept, { ...sent, cases }, new Map(), [], picks).cases
    ).toEqual(cases)
    expect(
      withKnownIds(
        kept,
        { ...sent, cases },
        new Map([["new:1", "LP-013"]]),
        [],
        picks
      ).cases
    ).toEqual([{ of: "LP-013" }, { of: "LP-001" }])
  })

  it("sends the answers of a grid that follows the rows with its row", () => {
    const grid: ItemGridField = {
      key: "path",
      label: "Path",
      type: "itemGrid",
      required: true,
      itemsFrom: { field: "rows", column: "id", describedBy: "text" },
      itemName: "row",
      rowName: { one: "step", many: "steps" },
      rows: { fixed: ["First"] },
      before: [],
      after: [],
      cells: [
        { key: "s", label: "S", type: "number", min: 0, max: 9, decimals: 0 },
      ],
      foot: [],
    }

    const path = {
      own: {},
      cells: {
        "LP-001": { "1": { s: 1 } },
        "new:1": { "1": { s: 2 } },
        "new:2": { "1": { s: 3 } },
      },
    }

    expect(
      withKnownIds(kept, { ...sent, path }, new Map([["new:1", "LP-013"]]), [
        grid,
      ]).path
    ).toEqual({
      own: {},
      cells: {
        "LP-001": { "1": { s: 1 } },
        "LP-013": { "1": { s: 2 } },
        "#2": { "1": { s: 3 } },
      },
    })
  })

  it("sends the answers of a grid whose items and rows are both new", () => {
    const grid: ItemGridField = {
      key: "levels",
      label: "Levels",
      type: "itemGrid",
      required: true,
      itemsFrom: { field: "factors", column: "id", describedBy: "name" },
      itemName: "factor",
      rowName: { one: "run", many: "runs" },
      rows: {
        from: {
          field: "rows",
          column: "id",
          shows: [{ key: "id", label: "Run" }],
        },
      },
      before: [],
      after: [],
      cells: [
        { key: "s", label: "S", type: "number", min: 0, max: 9, decimals: 0 },
      ],
      foot: [],
    }

    const levels = {
      own: {},
      cells: {
        "new:7": { "new:1": { s: 1 }, "LP-001": { s: 2 }, "new:2": { s: 3 } },
      },
    }

    expect(
      withKnownIds(
        [
          {
            table: "factors",
            column: "id",
            prefix: "F-",
            digits: 1,
            keptIn: "lastFactor",
          },
          ...kept,
        ],
        { ...sent, factors: [{ id: "new:7" }], levels },
        new Map([["new:1", "LP-013"]]),
        [grid]
      ).levels
    ).toEqual({
      own: {},
      cells: {
        "#0": { "LP-013": { s: 1 }, "LP-001": { s: 2 }, "#2": { s: 3 } },
      },
    })
  })
})
