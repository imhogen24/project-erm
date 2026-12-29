import { describe, expect, it } from "vitest"

import { matchedRows } from "./matched-rows"

const pairs = (before: string, after: string) =>
  matchedRows([...before], [...after]).map((pair) => [
    pair.before === undefined ? "-" : before[pair.before],
    pair.after === undefined ? "-" : after[pair.after],
  ])

describe("rows without an ID", () => {
  it("matches equal rows first, in their order", () => {
    expect(pairs("abc", "xabc")).toEqual([
      ["-", "x"],
      ["a", "a"],
      ["b", "b"],
      ["c", "c"],
    ])
  })

  it("matches what is left between them by place, and the rest is new or removed", () => {
    expect(pairs("abc", "axyc")).toEqual([
      ["a", "a"],
      ["b", "x"],
      ["-", "y"],
      ["c", "c"],
    ])
    expect(pairs("abbc", "axc")).toEqual([
      ["a", "a"],
      ["b", "x"],
      ["b", "-"],
      ["c", "c"],
    ])
    expect(pairs("", "ab")).toEqual([
      ["-", "a"],
      ["-", "b"],
    ])
    expect(pairs("ab", "")).toEqual([
      ["a", "-"],
      ["b", "-"],
    ])
  })

  it("gives every row once in a list too long to compare whole", () => {
    const before = Array.from({ length: 3000 }, (_, index) => `row ${index}`)
    const after = before.filter((_, index) => index !== 1500)
    const found = matchedRows(before, after)

    expect(found).toHaveLength(3000)
    expect(found.filter((pair) => pair.after === undefined)).toEqual([
      { before: 1500 },
    ])
  })
})
