import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { describe, expect, it } from "vitest"

import "@/lib/tools"
import { sampleMathGroups } from "@/scripts/db/seed-layout"
import { equationNames, OWN } from "@/workbooks/02C/equations"

import {
  calculationsOf,
  factorText,
  mathProblems,
  mathValues,
  resultText,
} from "./calculations"
import { tableOf } from "./gate"
import { startingLimits, type LimitsNow } from "./project-limits"
import { MATH_GROUPS } from "./tool-id"

// As it is saved, with the IDs the app gives.
const sample = withGivenIds(MATH_GROUPS, undefined, sampleMathGroups)

const calculation = (id: string) =>
  tableOf(sample, "calculations").find((row) => row.id === id)!

const withMinimum = (minimum: number): LimitsNow => ({
  ...startingLimits,
  min_safety_factor: minimum,
})

// What the card of one calculation shows: its result, its factor and Pass?
function shown(row: JsonObject, limits = startingLimits) {
  const [card] = tableOf(
    mathValues({ calculations: [row] }, { limits }),
    "calculations"
  )

  return [card!.result, card!.ratio, card!.pass]
}

describe("the calculations of the sheet", () => {
  it.each([
    ["MM-1", "7.069 m/s", "1.414"],
    ["MM-2", "31.831 N·m", "2.042"],
    ["MM-3", "6.004 MPa", "19.986"],
    ["MM-4", "32.067 MPa", "6.392"],
    ["MM-5", "0.5 mm", "2"],
    ["MM-6", "0.212 mm", "4.72"],
    ["MM-7", "3.8", "3.8"],
    ["MM-8", "24.5 k-hrs", "2.449"],
  ])("%s gives %s, %s and passes", (id, result, factor) => {
    expect(shown(calculation(id))).toEqual([result, factor, "Pass"])
  })

  it("cover every equation of the list but the team's own", () => {
    expect(
      tableOf(sample, "calculations").map(({ equation }) => equation)
    ).toEqual(equationNames.filter((name) => name !== OWN))
  })
})

const own = {
  equation: OWN,
  ownEquation: "F = k·x",
  ownResult: 50,
  ownUnit: "N",
  ownCheck: "Safety factor",
  limit: 90,
}

describe("what passes", () => {
  it.each([
    [
      "a moment of 272",
      { ...calculation("MM-4"), bendingMoment: 272 },
      ["102.614 MPa", "1.997", "Fail"],
    ],
    [
      "the shock torque",
      { ...calculation("MM-3"), torque: 79.575 },
      ["15.01 MPa", "7.994", "Pass"],
    ],
    [
      "a drum that touches its shell",
      { ...calculation("MM-5"), shellRadius: 150.5 },
      ["2 mm", "0.5", "Fail"],
    ],
    [
      "the same with a limit it is within",
      { ...calculation("MM-5"), shellRadius: 150.5, limit: 5 },
      ["2 mm", "2.5", "Fail"],
    ],
    [
      "a clearance right on its target",
      { ...calculation("MM-5"), runout: 0 },
      ["0 mm", "-", "Pass"],
    ],
    ["a factor of 1.8", own, ["50 N", "1.8", "Fail"]],
    [
      "a result over its At least",
      { ...own, ownCheck: "At least", ownResult: 12, limit: 10 },
      ["12 N", "1.2", "Pass"],
    ],
    [
      "a result under its At least",
      { ...own, ownCheck: "At least", ownResult: 9, limit: 10 },
      ["9 N", "0.9", "Fail"],
    ],
    [
      "a result right on its At most",
      { ...own, ownCheck: "At most", ownResult: 10, limit: 10 },
      ["10 N", "1", "Pass"],
    ],
    [
      "a result over its At most",
      { ...own, ownCheck: "At most", ownResult: 10.0004, limit: 10 },
      ["10 N", "0.999", "Fail"],
    ],
    [
      "a factor right on the limit",
      { ...own, ownResult: 45 },
      ["45 N", "2", "Pass"],
    ],
    [
      "a tipping factor just under the limit, which never looks like 2",
      { ...calculation("MM-7"), restoringMoment: 99.98 },
      ["1.999", "1.999", "Fail"],
    ],
  ])("%s", (_name, row, expected) => {
    expect(shown(row)).toEqual(expected)
  })

  it("follows the project's minimum safety factor, but only for strength", () => {
    const at = (id: string) => shown(calculation(id), withMinimum(2.5))[2]

    expect(at("MM-2")).toBe("Fail")
    expect(at("MM-1")).toBe("Pass")
    expect(at("MM-5")).toBe("Pass")
    expect(at("MM-7")).toBe("Pass")
  })
})

describe("a calculation that is not filled in", () => {
  it.each([
    ["no equation", { purpose: "Something" }],
    ["an input missing", { ...calculation("MM-4"), diameter: undefined }],
    ["an input of 0", { ...calculation("MM-4"), diameter: 0 }],
    ["a runout below 0", { ...calculation("MM-5"), runout: -1 }],
    ["no unit of its own", { ...own, ownUnit: " " }],
    ["no equation of its own", { ...own, ownEquation: undefined }],
    ["no check of its own", { ...own, ownCheck: undefined }],
  ])("shows - with %s", (_name, row) => {
    // SAFETY: a key left undefined is a cell nobody filled in.
    expect(shown(JSON.parse(JSON.stringify(row)) as JsonObject)).toEqual([
      "-",
      "-",
      "-",
    ])
  })

  it("has its result while only the limit is missing", () => {
    expect(shown({ ...calculation("MM-4"), limit: "" })).toEqual([
      "32.067 MPa",
      "-",
      "-",
    ])
  })
})

describe("numbers", () => {
  it("round a result and cut a factor", () => {
    expect(resultText(1.9996)).toBe("2")
    expect(resultText(1160)).toBe("1160")
    expect(factorText(1.9996)).toBe("1.999")
    // 2.042 × 1000 is not a whole number in a computer.
    expect(factorText(2.042)).toBe("2.042")
    expect(factorText(4.72)).toBe("4.72")
  })
})

describe("the totals and the groups", () => {
  it("are those of the sheet", () => {
    const values = mathValues(sample, { limits: startingLimits })

    expect(values).toMatchObject({
      groupsVerified: "14 of 14",
      calculationsPassed: "8 of 8",
      lowestFactor: "2.042",
    })
    expect(
      tableOf(values, "groups").map(({ modelResults }) => modelResults)
    ).toEqual([
      "MM-6: 0.212 mm; MM-7: 3.8",
      "MM-1: 7.069 m/s",
      "MM-3: 6.004 MPa",
      "MM-8: 24.5 k-hrs",
      "MM-2: 31.831 N·m",
      "-",
      "MM-5: 0.5 mm",
      "-",
      "-",
      "-",
      "-",
      "MM-7: 3.8",
      "-",
      "MM-6: 0.212 mm; MM-7: 3.8",
    ])
  })

  it("have no lowest factor before there is one", () => {
    expect(mathValues({}, { limits: startingLimits })).toMatchObject({
      groupsVerified: "0 of 0",
      calculationsPassed: "0 of 0",
      lowestFactor: "-",
    })
  })

  it("leave a removed calculation out of the results", () => {
    const [group] = tableOf(
      mathValues(
        {
          groups: [{ id: "CG-01", models: "MM-1, MM-9" }],
          calculations: [calculation("MM-1")],
        },
        { limits: startingLimits }
      ),
      "groups"
    )

    expect(group!.modelResults).toBe("MM-1: 7.069 m/s")
  })
})

describe("what later phases read", () => {
  it("is each calculation with its result, unit, limit and factor", () => {
    const all = calculationsOf(sample)

    expect(all).toHaveLength(8)
    expect(all[3]).toMatchObject({
      id: "MM-4",
      purpose: "Shaft bending stress under drum load",
      unit: "MPa",
      check: "Safety factor",
      limit: 205,
    })
    expect(all[3]!.result).toBeCloseTo(32.067, 3)
    expect(all[3]!.factor).toBeCloseTo(6.393, 3)
    expect(all[6]).toMatchObject({ unit: "", limit: undefined, factor: 3.8 })
    expect(calculationsOf(undefined)).toEqual([])
  })
})

describe("what is wrong", () => {
  const cardOf = (row: JsonObject) =>
    mathProblems({ calculations: [row] }).map(({ column, message }) => [
      column,
      message,
    ])

  it("is nothing in the sample", () => {
    expect(mathProblems(sample)).toEqual([])
  })

  it("is a number that cannot be right, only of a cell the equation uses", () => {
    expect(cardOf({ ...calculation("MM-5"), runout: -0.1 })).toEqual([
      ["runout", "Enter 0 or more."],
    ])
    expect(cardOf({ ...calculation("MM-5"), runout: 0 })).toEqual([])
    expect(cardOf({ ...calculation("MM-4"), diameter: 0, limit: -1 })).toEqual([
      ["diameter", "Enter a number above 0."],
      ["limit", "Enter a number above 0."],
    ])
    expect(cardOf({ ...calculation("MM-7"), limit: -1, span: -1 })).toEqual([])
    expect(cardOf({ ...own, ownResult: 0 })).toEqual([
      ["ownResult", "Enter a number above 0."],
    ])
  })

  it("is a group with no calculation that does not say what it rests on", () => {
    const groupOf = (row: JsonObject) => mathProblems({ groups: [row] })

    expect(groupOf({ name: "Hopper" })).toEqual([
      {
        field: "groups",
        row: 0,
        column: "otherBasis",
        message: "Pick a calculation or say what it is based on.",
      },
      {
        field: "groups",
        row: 0,
        column: "keyMetric",
        message: "Fill in the key metric.",
      },
    ])
    expect(groupOf({ models: "MM-1" })).toEqual([])
    expect(groupOf({ otherBasis: "ISO 12100", keyMetric: "12 mm" })).toEqual([])
  })
})
