import { describe, expect, it } from "vitest"

import { isEarlier, versionNumber } from "./phase-versions"

describe("the versions listed as earlier ones", () => {
  // The table of version numbers, row by row.
  it.each([
    ["version 2 is approved", 2, false, [1], [1]],
    ["a request is approved", 2, true, [1, 2], [2, 1]],
    ["version 2 is put back", 2, false, [1, 2], [1]],
    ["another request is approved", 2, true, [1, 2], [2, 1]],
    ["the phase is approved again", 3, false, [1, 2], [2, 1]],
    ["the first approval", 1, false, [], []],
  ])("once %s", (_what, version, isChanging, kept, listed) => {
    expect(
      kept
        .filter((number) => isEarlier(number, { version, isChanging }))
        .toReversed()
    ).toEqual(listed)
  })
})

describe("the number in an address", () => {
  it.each([
    ["1", 1],
    ["12", 12],
    ["0", undefined],
    ["01", undefined],
    ["1.0", undefined],
    ["-1", undefined],
    ["1e1", undefined],
    [" 1", undefined],
    ["", undefined],
    ["99999999999999999999", undefined],
  ])("%j", (text, number) => {
    expect(versionNumber(text)).toBe(number)
  })
})
