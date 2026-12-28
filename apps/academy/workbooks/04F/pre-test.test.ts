import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { withCopiedLists } from "@/lib/copied-lists"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import {
  limitFieldsOf,
  limitOf,
  limitsOfRoute,
  startingLimits,
} from "@/lib/project-limits"
import { testPlanProblems, type TestPlanState } from "@/lib/test-plan"
import { PRE_TEST } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"

import { preTest } from "./pre-test"
import { REGISTER } from "../instrument-picks"
import { preTestValues, uncertaintiesOf } from "./pre-test-values"
import { checkStates, testingClearance } from "./testing-clearance"
import { PRE, without, withoutRow, withRow, work } from "@/samples/test-data"

const check = (id: string, given: Parameters<typeof work>[0] = {}) => {
  const { found, problem } = gateOf("04F")
    .checks.find((each) => each.id === id)!
    .run(work(given))

  return [found, problem]
}

const shown = (pre: JsonObject, given: Parameters<typeof work>[0] = {}) =>
  preTestValues(pre, work({ pre, ...given }))

// Its list offers the instruments it holds a copy of.
const offered = (pre: JsonObject) => withCopiedLists(preTest, preTest, pre)

const said = (pre: JsonObject) =>
  typedProblems(PRE_TEST, pre, offered(pre), work({ pre })).map(
    ({ field, row, column, message }) => [field, row, column, message]
  )

const onNo = withRow(PRE, "checks", "PRE-03", { cleared: "No" })

// INS-03 was calibrated on 1 October 2026, for 180 days.
const checkedOn = (day: string) =>
  withRow(PRE, "checks", "PRE-02", { checkedOn: day })

const quantity = (cells: JsonObject) =>
  withRow(PRE, "uncertainty", "UNC-01", cells)

describe("a pre-test check", () => {
  const cleared = (pre: JsonObject) =>
    checkStates(pre).flatMap(({ id, isCleared }) => (isCleared ? [] : [id]))

  it("is cleared once it is complete, on Yes, and its instruments were calibrated that day", () => {
    expect(cleared(PRE)).toEqual([])
    expect(cleared(onNo)).toEqual(["PRE-03"])
    expect(cleared(withRow(PRE, "checks", "PRE-04", { actual: " " }))).toEqual([
      "PRE-04",
    ])
    expect(cleared(withRow(PRE, "checks", "PRE-04", { owner: "" }))).toEqual([
      "PRE-04",
    ])
    // The first and the last day of a certificate both count.
    expect(cleared(checkedOn("2026-10-01"))).toEqual([])
    expect(cleared(checkedOn("2026-09-30"))).toEqual(["PRE-02"])
  })

  it("is on hold with an instrument that ran out or was removed", () => {
    const short = {
      ...PRE,
      [REGISTER]: tableOf(PRE, REGISTER).map((row) =>
        row.id === "INS-03" ? { ...row, interval: 30 } : row
      ),
    }

    expect(cleared(short)).toEqual(["PRE-02"])
    expect(
      cleared({
        ...PRE,
        [REGISTER]: tableOf(PRE, REGISTER).filter(({ id }) => id !== "INS-03"),
      })
    ).toEqual(["PRE-02"])
  })

  it("says Cleared or Hold, and nothing in a row nobody has written in", () => {
    const added = {
      ...onNo,
      checks: [...tableOf(onNo, "checks"), { id: "PRE-06", cleared: "No" }],
    }

    expect(
      tableOf(shown(added), "checks").map(({ clearance }) => clearance)
    ).toEqual(["Cleared", "Cleared", "Hold", "Cleared", "Cleared", "-"])
  })
})

describe("testing", () => {
  it("is cleared with five checks and an approved plan", () => {
    expect(testingClearance(work())).toEqual({ isCleared: true })
    expect(shown(PRE)).toMatchObject({
      checksCleared: "5 of 5",
      testPlan: "Approved",
      testing: "Cleared for testing",
    })
    expect(check("CHK-03")).toEqual(["5 of 5", undefined])
  })

  it.each(Object.entries(testPlanProblems))(
    "is on hold while the plan is on %s",
    (state, missing) => {
      // SAFETY: the keys of the messages are the states.
      const testPlan = state as TestPlanState

      expect(testingClearance(work({ testPlan }))).toEqual({
        isCleared: false,
        missing,
      })
      expect(shown(PRE, { testPlan }).testing).toBe("Hold test execution")
      expect(check("CHK-03", { testPlan })).toEqual(["5 of 5", missing])
    }
  )

  it.each([
    [
      withoutRow(PRE, "checks", "PRE-05"),
      "4 of 5",
      "Only 4 of 5 checks are complete.",
    ],
    [
      withRow(PRE, "checks", "PRE-05", { target: "" }),
      "4 of 5",
      "Only 4 of 5 checks are complete.",
    ],
    [onNo, "4 of 5", "Not cleared: PRE-03."],
    [checkedOn("2026-09-30"), "4 of 5", "Not cleared: PRE-02."],
    [
      { ...PRE, checks: [...tableOf(PRE, "checks"), { id: "PRE-06" }] },
      "5 of 6",
      "Not cleared: PRE-06.",
    ],
    [{}, "0 of 5", "Only 0 of 5 checks are complete."],
  ])("is on hold for a reason, %#", (pre, found, missing) => {
    expect(testingClearance(work({ pre })).missing).toBe(missing)
    expect(shown(pre)).toMatchObject({
      checksCleared: found,
      testing: "Hold test execution",
    })
    expect(check("CHK-03", { pre })).toEqual([found, missing])
  })

  it("names the plan before the checks", () => {
    expect(
      testingClearance(work({ pre: onNo, testPlan: "changed" })).missing
    ).toBe(testPlanProblems.changed)
  })
})

describe("the uncertainty of a measurement", () => {
  it("is twice the combined one, in percent of the nominal value", () => {
    expect(
      uncertaintiesOf(PRE).map(({ combined, expanded }) => [combined, expanded])
    ).toEqual([
      [0.144222, 0.288444],
      [1.390144, 2.780288],
      [12.419742, 24.839485],
      [0.531507, 1.063015],
      [0.064031, 0.128062],
    ])

    expect(
      uncertaintiesOf(PRE).map(({ relative }) => relative!.toFixed(4))
    ).toEqual(["2.5302", "1.8535", "2.5476", "2.5310", "3.2421"])
    expect(shown(PRE)).toMatchObject({
      highestUncertainty: "3.24%",
      uncertaintyLimit: "3.5%",
    })
    expect(tableOf(shown(PRE), "uncertainty")[0]).toMatchObject({
      combined: "0.144222",
      expanded: "0.288444",
      relative: "2.53",
      gate: "Pass",
    })
  })

  it("passes at the limit and not over it", () => {
    const row = (typeB: number) => {
      const pre = quantity({ nominal: 100, typeA: 1.4, typeB })
      const [first] = uncertaintiesOf(pre)

      return [
        first!.combined,
        first!.expanded,
        first!.relative,
        tableOf(shown(pre), "uncertainty")[0]!.gate,
      ]
    }

    expect(row(1.05)).toEqual([1.75, 3.5, 3.5, "Pass"])
    expect(row(1.06)).toEqual([1.756018, 3.512036, 3.512036, "Over"])
  })

  it("is none without a nominal value, never 0%", () => {
    const pre = quantity({ nominal: null })

    expect(tableOf(shown(pre), "uncertainty")[0]).toMatchObject({
      relative: "-",
      gate: "-",
    })
    expect(uncertaintiesOf(pre)[0]!.isFinished).toBe(false)
    expect(shown({}).highestUncertainty).toBe("-")
  })
})

describe("CHK-04", () => {
  it("passes with five exact quantities", () => {
    expect(check("CHK-04")).toEqual(["3.24%", undefined])
  })

  it("names what is missing first, then what is over", () => {
    expect(
      check("CHK-04", { pre: withoutRow(PRE, "uncertainty", "UNC-05") })
    ).toEqual(["2.55%", "Only 4 of 5 quantities are complete."])

    const added = {
      ...PRE,
      uncertainty: [...tableOf(PRE, "uncertainty"), { id: "UNC-06" }],
    }

    expect(check("CHK-04", { pre: added })[1]).toBe("Not complete yet: UNC-06.")

    const limits = { ...startingLimits, max_relative_uncertainty: 3 }

    expect(check("CHK-04", { limits })).toEqual(["3.24%", "Over 3%: UNC-05."])
    expect(
      check("CHK-04", {
        pre: quantity({ nominal: 100, typeA: 1.4, typeB: 1.06 }),
      })
    ).toEqual(["3.51%", "Over 3.5%: UNC-01."])
  })
})

describe("what is wrong as it is typed", () => {
  it("is said at the cell", () => {
    expect(said(PRE)).toEqual([])

    for (const [cells, column, message] of [
      [{ typeA: 0, typeB: 0 }, "typeB", "One of the two must be more than 0."],
      [{ nominal: 0 }, "nominal", "This must be more than 0."],
      [{ nominal: -1 }, "nominal", "This must be more than 0."],
      [{ typeA: -0.1 }, "typeA", "This cannot be below 0."],
      [{ typeB: -0.1 }, "typeB", "This cannot be below 0."],
    ] as const) {
      expect(said(quantity(cells))).toEqual([
        ["uncertainty", 0, column, message],
      ])
      expect(uncertaintiesOf(quantity(cells))[0]!.isFinished).toBe(false)
    }

    // One of the two may be 0.
    expect(said(quantity({ typeA: 0 }))).toEqual([])
  })

  it("names an instrument that was not calibrated, only on Yes", () => {
    const message = "INS-03 was not calibrated on this day."
    const late = checkedOn("2026-09-30")

    expect(said(late)).toEqual([["checks", 1, "instruments", message]])
    expect(said(withRow(late, "checks", "PRE-02", { cleared: "No" }))).toEqual(
      []
    )
    expect(
      said(
        withRow(late, "checks", "PRE-02", {
          instruments: "INS-03, INS-05",
        })
      )[0]![3]
    ).toBe("INS-03, INS-05 were not calibrated on this day.")
  })

  it("is nothing on a new screen", () => {
    expect(
      said({
        checks: Array.from({ length: 5 }, () => ({ cleared: "No" })),
        uncertainty: [{}, {}, {}, {}, {}],
      })
    ).toEqual([])
  })
})

it("has a limit for research that starts on 3.5% and takes 0.1 to 50", () => {
  const key = "max_relative_uncertainty"

  const takes = (value: string) =>
    limitFieldsOf(key).safeParse({ value, reason: "Why" }).success

  expect(limitsOfRoute("AC-RD").map((limit) => limit.key)).toContain(key)
  expect(limitsOfRoute("AC-PD").map((limit) => limit.key)).not.toContain(key)
  expect(startingLimits[key]).toBe(3.5)
  expect(limitOf(key)).toMatchObject({
    name: "Maximum relative uncertainty",
    unit: "%",
    rule: "at_most",
  })
  expect(["0.1", "50", "0.09", "51"].map(takes)).toEqual([
    true,
    true,
    false,
    false,
  ])
})

it("reads the instruments from the screen's own copy, also before its first save", () => {
  const typed = without(checkedOn("2026-09-30"), REGISTER)

  expect(
    typedProblems(PRE_TEST, typed, offered(PRE), work({ pre: PRE }))
  ).toHaveLength(1)
})
