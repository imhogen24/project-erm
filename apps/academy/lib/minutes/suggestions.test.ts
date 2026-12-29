import { describe, expect, it } from "vitest"

import { notUsed, whyNotAccept, whyNotFit } from "./suggestions"

const change = { table: "tasks", rowId: "ACT-01", held: { dueDate: "" } }

const withTask = (task: Record<string, string>) => ({ tasks: [task] })

describe("whether a suggestion still fits the rows", () => {
  it("always does for a new row", () => {
    expect(whyNotFit({ ...change, rowId: null, held: {} }, {})).toBeUndefined()
  })

  it("does while its cells hold what the AI read, whatever else changed", () => {
    expect(
      whyNotFit(change, withTask({ id: "ACT-01", action: "Other" }))
    ).toBeUndefined()
  })

  it("says when a cell or the row is not what it was", () => {
    expect(
      whyNotFit(change, withTask({ id: "ACT-01", dueDate: "2026-12-20" }))
    ).toBe("This row was changed since.")
    expect(whyNotFit(change, withTask({ id: "ACT-02" }))).toBe(
      "This row was removed."
    )
  })

  it("says when all it would give is gone", () => {
    expect(
      whyNotAccept({ ...change, namesGone: true }, withTask({ id: "ACT-01" }))
    ).toBe("The person or record it names is gone.")
  })
})

it("counts what Finalize leaves unused", () => {
  expect([notUsed(1), notUsed(2)]).toEqual([
    "1 AI suggestion is not used.",
    "2 AI suggestions are not used.",
  ])
})
