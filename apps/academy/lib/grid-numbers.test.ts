import { expect, it } from "vitest"

import { numbersByRow } from "./grid-numbers"

it("reads the numbers held of each row, in the order of the items", () => {
  const numbersOf = numbersByRow(
    {
      B: {
        "R-1": { level: 2 },
        "R-2": { level: { letter: "A", text: "Some" } },
      },
      A: { "R-1": { level: 1 } },
      Gone: { "R-1": { level: 9 } },
    },
    ["A", "B", "C"],
    "level"
  )

  expect([...numbersOf("R-1")]).toEqual([
    ["A", 1],
    ["B", 2],
  ])
  expect(numbersOf("R-2").size).toBe(0)
  expect(numbersOf("R-3").size).toBe(0)
})
