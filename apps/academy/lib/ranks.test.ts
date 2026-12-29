import { expect, it } from "vitest"

import { firstById } from "./first-by-id"
import { ranksOf } from "./ranks"

it("gives equal numbers one rank, and the next the count of those above it", () => {
  expect([...ranksOf([3, 9, 9, 1])]).toEqual([
    [9, 1],
    [3, 3],
    [1, 4],
  ])
})

it("finds the first of two rows with one ID, and no row without one", () => {
  const byId = firstById([
    { id: "", name: "None" },
    { id: "A", name: "First" },
    { id: "A", name: "Second" },
  ])

  expect(byId.get("A")?.name).toBe("First")
  expect(byId.has("")).toBe(false)
})
