import { describe, expect, it } from "vitest"

import { inUnit, meetsTarget, targetIn, targetText } from "./spec-targets"

const AT_LEAST_150 = { comparison: "At least", target: 150 } as const

describe("a target in words", () => {
  it.each([
    [AT_LEAST_150, "kg/hr", "At least 150 kg/hr"],
    [{ comparison: "At most", target: 3 }, "s", "At most 3 s"],
    [{ comparison: "At most", target: 0 }, "drops/min", "At most 0 drops/min"],
    [{ comparison: "Exactly", target: 1350 }, "rpm", "Exactly 1350 rpm"],
    [
      { comparison: "Between", target: 40, upTo: 120 },
      "mm",
      "Between 40 and 120 mm",
    ],
    [{ comparison: "Is", targetText: "AISI 304" }, "grade", "AISI 304"],
    [AT_LEAST_150, "", "At least 150"],
    [AT_LEAST_150, "-", "At least 150"],
    [{}, "mm", "-"],
    [{ comparison: "At least" }, "mm", "-"],
    [{ comparison: "Between", target: 40 }, "mm", "-"],
    [{ comparison: "Is", targetText: " " }, "mm", "-"],
  ])("%j in %s is %s", (row, unit, text) => {
    expect(targetText(targetIn(row), unit)).toBe(text)
  })

  it("has no unit unless one is given, as on the website", () => {
    expect(targetText(AT_LEAST_150)).toBe("At least 150")
    expect(inUnit(4, "drops/min")).toBe("4 drops/min")
  })
})

describe("a measured number", () => {
  it.each([
    ["At least", 150, undefined, 168, true],
    ["At least", 150, undefined, 150, true],
    ["At least", 150, undefined, 149.9, false],
    ["At most", 3, undefined, 2.3, true],
    ["At most", 3, undefined, 3, true],
    ["At most", 3, undefined, 3.01, false],
    ["At most", 0, undefined, 0, true],
    ["Between", 40, 120, 40, true],
    ["Between", 40, 120, 120, true],
    ["Between", 40, 120, 121, false],
    ["Between", 40, 120, 39.9, false],
    ["Exactly", 1350, undefined, 1350, true],
    ["Exactly", 1350, undefined, 1349, false],
    // Both are rounded to six decimals.
    ["At most", 0.3, undefined, 0.1 + 0.2, true],
    ["Exactly", 0.3, undefined, 0.300001, false],
    ["At least", undefined, undefined, 5, undefined],
    ["Between", 40, undefined, 50, undefined],
    ["Is", undefined, undefined, 304, undefined],
  ] as const)(
    "%s %s %s, measured %d: %s",
    (comparison, target, upTo, measured, meets) => {
      expect(
        meetsTarget(
          { comparison, target, upTo, targetText: undefined },
          measured
        )
      ).toBe(meets)
    }
  )
})
