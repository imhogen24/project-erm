import { describe, expect, it } from "vitest"

import { isSameButLeft, withLeftCells } from "./left-cells"

const leaves = [{ table: "questions", column: "signOff", otherwise: "Pending" }]

const kept = [
  {
    table: "questions",
    column: "id",
    prefix: "Q-",
    digits: 2,
    keptIn: "last",
  },
]

const row = (id: string, response: string, signOff: string) => ({
  id,
  response,
  signOff,
})

describe("a cell that undo leaves", () => {
  it("is no step when nothing else changed", () => {
    const isSame = (one: object[], other: object[], field = "questions") =>
      isSameButLeft(leaves, field, one, other)

    const before = [row("Q-01", "a", "Pending")]

    expect(isSame(before, [row("Q-01", "a", "Approved")])).toBe(true)
    expect(isSame(before, [row("Q-01", "b", "Approved")])).toBe(false)
    expect(isSame(before, [...before, row("Q-02", "", "Pending")])).toBe(false)
    // The same column of another table is an answer like any other.
    expect(isSame(before, [row("Q-01", "a", "Approved")], "notes")).toBe(false)
  })

  it("keeps what was given after the answer that goes back", () => {
    const held = { title: "x", questions: [row("Q-01", "a", "Pending")] }
    const now = { title: "y", questions: [row("Q-01", "b", "Approved")] }

    expect(withLeftCells(leaves, kept, held, now)).toEqual({
      title: "x",
      questions: [row("Q-01", "a", "Approved")],
    })
  })

  it("follows its row by ID, and a row that comes back is Pending", () => {
    const held = {
      questions: [row("Q-01", "a", "Approved"), row("Q-02", "b", "Pending")],
    }

    const now = { questions: [row("Q-02", "b", "Approved")] }

    expect(withLeftCells(leaves, kept, held, now)).toEqual({
      questions: [row("Q-01", "a", "Pending"), row("Q-02", "b", "Approved")],
    })
  })
})
