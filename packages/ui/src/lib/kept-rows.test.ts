import type { KeptColumn } from "@imhogen/engine/fields/kept-ids"
import type { FormValues } from "@imhogen/engine/fields/values"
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

  it("goes to the server without its stand-in, and everything else as it is", () => {
    expect(withKnownIds(kept, sent, new Map())).toEqual({
      rows: [{ id: "LP-001" }, {}, { text: "b" }],
      other: "text",
    })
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
    ).toEqual({ rows: [{ id: "LP-014", text: "b" }, {}] })
  })
})
