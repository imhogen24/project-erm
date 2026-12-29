import type { JsonObject } from "@imhogen/engine/db/schema"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import "@/lib/tools"
import { ABOVE_ZERO } from "@/lib/calculations"
import { varianceOf } from "@/lib/closing-hours"
import { tableOf, type LastPhaseApproved } from "@/lib/gate"
import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import { targetIn, targetText } from "@/lib/spec-targets"
import {
  BASIS_VALUES,
  closedWork,
  skipping,
  withRows,
} from "@/workbooks/04H/testing"
import { NEW_LINE, PRODUCT, RAW_FEED_RATE } from "@/workbooks/04H/vault-tables"
import { sampleResearchVault } from "@/scripts/db/research-closing-answers"

import {
  NO_FEED_RATE,
  NO_TARGET,
  passingResearchVaultAnswers,
  primaryCost,
  researchChecklistOf,
  researchHoursTotals,
  researchVaultChecks,
  researchVaultProblems,
  researchVaultValues,
  THERE_ALREADY,
} from "./research-vault"
import { REQS_AND_CONSTRAINTS, RESEARCH_VAULT } from "./tool-id"
import { typedProblems } from "./typed-problems"

const work = closedWork()

const withoutP7 = skipping(work, ["04G"])

// The sample as it is saved, with the IDs its rows get.
const numbered = (rows: JsonObject[], prefix: string) =>
  rows.map((row, index) => ({ id: `${prefix}0${index + 1}`, ...row }))

const sample: JsonObject = {
  ...sampleResearchVault,
  handoffs: numbered(tableOf(sampleResearchVault, "handoffs"), "HND-"),
  designTargets: numbered(
    tableOf(sampleResearchVault, "designTargets"),
    "HTG-"
  ),
  lineBasis: numbered(tableOf(sampleResearchVault, "lineBasis"), "HBS-"),
}

const changed = (
  table: string,
  index: number,
  cells: JsonObject,
  values: JsonObject = sample
): JsonObject => ({
  ...values,
  [table]: tableOf(values, table).map((row, at) =>
    at === index ? { ...row, ...cells } : row
  ),
})

const without = (
  table: string,
  isOut: (row: JsonObject) => boolean
): JsonObject => ({
  ...sample,
  [table]: tableOf(sample, table).filter((row) => !isOut(row)),
})

const added = (table: string, row: JsonObject): JsonObject => ({
  ...sample,
  [table]: [...tableOf(sample, table), row],
})

const problems = (values: JsonObject, approvedWork?: LastPhaseApproved) =>
  researchVaultProblems(values, { approvedWork: approvedWork ?? work })

const run = (id: string, values: JsonObject | undefined, of = work) => {
  const { found, problem } = researchVaultChecks
    .find((check) => check.id === id)!
    .run({
      records: { [RESEARCH_VAULT]: values },
      limits: startingLimits,
      approvedWork: of,
    })

  return { found, problem }
}

describe("the closing checklist", () => {
  const WAITS = "At final approval"

  it("says what waits, what is optional and that the hours are there", () => {
    expect(researchChecklistOf(sample, work)).toEqual([
      WAITS,
      WAITS,
      WAITS,
      "Optional",
      "Done",
      WAITS,
    ])
  })

  it("has ARC-05 Open exactly while G-8.4 fails", () => {
    const short = changed("hours", 5, { actual: null })

    expect(run("G-8.4", short).problem).toBe("Not complete: P6.")
    expect(researchChecklistOf(short, work)[4]).toBe("Open")
    expect(researchChecklistOf(undefined, work)[4]).toBe("Open")
  })

  it("is Done five times and Optional once when the project is finished", () => {
    expect(
      researchChecklistOf(undefined, { ...work, isFinished: true })
    ).toEqual(["Done", "Done", "Done", "Optional", "Done", "Done"])
  })
})

describe("the cost under ACK-03", () => {
  it("is the approach on Primary in the approved P5.1", () => {
    expect(primaryCost(work)).toBe("SOL-01: GHS 245,000")
    expect(
      tableOf(researchVaultValues(sample, { approvedWork: work }), "limits")
    ).toEqual([
      { about: "-" },
      { about: "-" },
      { about: "SOL-01: GHS 245,000" },
    ])
  })

  it("is - without one, without its cost and without approved work", () => {
    const with_ = (cells: JsonObject) =>
      withRows(work, REQS_AND_CONSTRAINTS, "approaches", (rows) =>
        rows.map((row) =>
          row.selected === "Primary" ? { ...row, ...cells } : row
        )
      )

    expect(primaryCost(with_({ selected: "Fallback" }))).toBe("-")
    expect(primaryCost(with_({ capex: null }))).toBe("-")
    expect(primaryCost(undefined)).toBe("-")
  })
})

describe("the hours", () => {
  it.each([
    [12, 11, "-1", "-8.3%"],
    [14, 15.5, "+1.5", "+10.7%"],
    [16, 15, "-1", "-6.3%"],
    [14, 13.5, "-0.5", "-3.6%"],
    [15, 16, "+1", "+6.7%"],
    [24, 26.5, "+2.5", "+10.4%"],
    [30, 31, "+1", "+3.3%"],
    [125, 128.5, "+3.5", "+2.8%"],
    [95, 97.5, "+2.5", "+2.6%"],
    [10, undefined, "-", "-"],
    [10, 10, "0", "0%"],
    // Half a step goes away from zero on both sides.
    [16, 17, "+1", "+6.3%"],
    [2, 2.125, "+0.13", "+6.3%"],
    [2, 1.875, "-0.13", "-6.3%"],
    // 0.35 is a little less than that as the computer keeps it.
    [2000, 2007, "+7", "+0.4%"],
    [2000, 1993, "-7", "-0.4%"],
  ])("compares %s with %s", (estimated, actual, variance, variancePercent) => {
    expect(varianceOf({ estimated, actual })).toEqual({
      variance,
      variancePercent,
    })
  })

  it("adds up the sheet, with and without P7", () => {
    expect(researchHoursTotals(sample, work)).toEqual({
      estimatedHours: "125",
      actualHours: "128.5",
      varianceHours: "+3.5 h",
      variancePercent: "+2.8%",
    })
    // What an older save still holds of P7 is in no total.
    expect(researchHoursTotals(sample, withoutP7)).toEqual({
      estimatedHours: "95",
      actualHours: "97.5",
      varianceHours: "+2.5 h",
      variancePercent: "+2.6%",
    })
  })

  it("compares the total only once every needed row has both numbers", () => {
    expect(
      researchHoursTotals(changed("hours", 1, { actual: null }), work)
    ).toMatchObject({
      estimatedHours: "125",
      actualHours: "113",
      varianceHours: "-",
      variancePercent: "-",
    })
  })

  it("says which rows are not needed", () => {
    const rows = tableOf(
      researchVaultValues(sample, { approvedWork: withoutP7 }),
      "hours"
    )

    expect(rows.map(({ needed }) => needed)).toEqual([
      ...Array.from({ length: 6 }, () => "Yes"),
      "Not needed",
    ])
    expect(rows[6]).toEqual({
      needed: "Not needed",
      variance: "-",
      variancePercent: "-",
    })
  })

  it("refuses hours that are not above 0, only in a needed row", () => {
    for (const actual of [0, -3]) {
      const values = changed("hours", 6, { actual })

      expect(problems(values)).toEqual([
        { field: "hours", row: 6, column: "actual", message: ABOVE_ZERO },
      ])
      expect(problems(values, withoutP7)).not.toContainEqual(
        expect.objectContaining({ field: "hours" })
      )
    }
  })
})

describe("G-8.3 and G-8.4", () => {
  it("name the limits that are not confirmed", () => {
    expect(run("G-8.3", sample)).toEqual({
      found: "2 of 3",
      problem: "Not confirmed: ACK-03.",
    })
    expect(run("G-8.3", undefined)).toEqual({
      found: "0 of 3",
      problem: "Not confirmed: ACK-01, ACK-02, ACK-03.",
    })
    expect(run("G-8.3", changed("limits", 2, { confirmed: "Yes" }))).toEqual({
      found: "3 of 3",
      problem: undefined,
    })
  })

  it("name the phases whose hours are not complete", () => {
    expect(run("G-8.4", sample)).toEqual({
      found: "7 of 7",
      problem: undefined,
    })

    const wrong: JsonObject[] = [
      { lesson: " " },
      { improvement: "" },
      { estimated: null },
      { actual: 0 },
    ]

    for (const cells of wrong) {
      expect(run("G-8.4", changed("hours", 5, cells))).toEqual({
        found: "6 of 7",
        problem: "Not complete: P6.",
      })
    }
  })

  it("ask nothing of a phase that was skipped", () => {
    expect(
      run("G-8.4", passingResearchVaultAnswers(withoutP7), withoutP7)
    ).toEqual({ found: "6 of 6", problem: undefined })
  })
})

describe("wrong answers", () => {
  it("are none in the sample", () => {
    expect(problems(sample)).toEqual([])
  })

  it("asks a product design for a target", () => {
    expect(problems({ ...sample, designTargets: [] })).toEqual([
      { field: "handoffs", row: 0, column: "becomes", message: NO_TARGET },
    ])
    expect(NO_TARGET).toBe("Add a target for this design below.")
  })

  it("asks a new line for its raw feed rate, whatever else is there", () => {
    expect(
      problems(
        without("lineBasis", ({ parameter }) => parameter === "Raw Feed Rate")
      )
    ).toEqual([
      { field: "handoffs", row: 1, column: "becomes", message: NO_FEED_RATE },
    ])
    expect(NO_FEED_RATE).toBe("Add the raw feed rate of this line below.")
  })

  it("asks nothing of later work", () => {
    expect(
      problems({
        ...sample,
        handoffs: [tableOf(sample, "handoffs")[2]!],
        designTargets: [],
        lineBasis: [],
      })
    ).toEqual([])
  })

  it("refuses one of the six twice for one handoff, at the second", () => {
    const twice = { for: "HND-02", parameter: "Raw Feed Rate", value: 900 }

    expect(problems(added("lineBasis", twice))).toEqual([
      {
        field: "lineBasis",
        row: 5,
        column: "parameter",
        message: THERE_ALREADY,
      },
    ])
    expect(THERE_ALREADY).toBe("This parameter is there already.")
  })

  it("takes the same one for another handoff, and Other as often as needed", () => {
    const two = added("handoffs", {
      ...tableOf(sample, "handoffs")[1],
      id: "HND-04",
    })

    expect(
      problems({
        ...two,
        lineBasis: [
          ...tableOf(sample, "lineBasis"),
          { for: "HND-04", parameter: "Raw Feed Rate", value: 900 },
        ],
      })
    ).toEqual([])
  })

  // The messages of 03C-P3.1.
  it.each(BASIS_VALUES)(
    "refuses %s of %s, as 03C-P3.1 does",
    (parameter, value, message) => {
      const row = { for: "HND-02", parameter, value }
      const values = { ...sample, lineBasis: [row] }

      expect(
        problems(values).filter(({ column }) => column === "value")
      ).toEqual(
        message
          ? [{ field: "lineBasis", row: 0, column: "value", message }]
          : []
      )
    }
  )

  it("refuses an upper value that is not above the target, as 02A-P1.6 does", () => {
    expect(
      problems(
        changed("designTargets", 0, { comparison: "Between", upTo: 1000 })
      )
    ).toEqual([
      {
        field: "designTargets",
        row: 0,
        column: "upTo",
        message: "The upper value must be above the target value.",
      },
    ])
  })

  it("refuses a pick of work that is not approved, such as of a skipped phase", () => {
    const skipped = skipping(work, ["04G"])

    expect(problems(sample, skipped)).toEqual(
      ["EVL-04", "EVL-01", "EVL-03"].map((id, row) => ({
        field: "handoffs",
        row,
        column: "buildsOn",
        message: `${id} is not one of the options`,
      }))
    )
  })
})

describe("the screen", () => {
  const tool = getTool(RESEARCH_VAULT)!

  const typed = (values: JsonObject) =>
    typedProblems(RESEARCH_VAULT, values, tool, {
      limits: startingLimits,
      records: {},
      approvedWork: undefined,
    })
      // The rows of other screens are filled in by the server.
      .filter(({ column }) => column !== "buildsOn")
      .map(({ field, row, column, message }) => [field, row, column, message])

  it("reads the factor of safety as At least 2 ratio", () => {
    const row = tableOf(sample, "designTargets")[1]!

    expect(targetText(targetIn(row), String(row.unit))).toBe("At least 2 ratio")
  })

  it("counts a target of a handoff that became something else as without a pick", () => {
    expect(typed(changed("handoffs", 0, { becomes: "Later work" }))).toEqual(
      [0, 1].map((row) => [
        "designTargets",
        row,
        "for",
        "HND-01 is not one of the options",
      ])
    )
    expect(typed(without("handoffs", ({ id }) => id === "HND-02"))).toEqual(
      [0, 1, 2, 3, 4].map((row) => [
        "lineBasis",
        row,
        "for",
        "HND-02 is not one of the options",
      ])
    )
  })

  it("gives the unit of the six, and leaves the one of another to the team", () => {
    const live = liveValues(RESEARCH_VAULT, sample, {
      limits: startingLimits,
      records: {},
      approvedWork: work,
    })!

    expect(tableOf(live, "lineBasis")).toEqual([
      { unit: "kg/hr" },
      { unit: "% WB" },
      { unit: "% WB" },
      {},
      {},
    ])
  })

  it("refuses a cell that is marked App", () => {
    const isTaken = (values: JsonObject) =>
      validateRecord(RESEARCH_VAULT, values, { forSubmit: false }).ok

    expect(isTaken(sample)).toBe(true)

    for (const values of [
      { ...sample, checklist: [{ status: "Done" }] },
      { ...sample, estimatedHours: "1" },
      changed("limits", 2, { about: "SOL-02: GHS 1" }),
      changed("hours", 0, { variance: "0" }),
      changed("hours", 0, { needed: "Not needed" }),
      changed("lineBasis", 0, { unit: "t/hr" }),
      changed("limits", 0, { limit: "It is a detailed design." }),
    ]) {
      expect(isTaken(values)).toBe(false)
    }
  })

  it("says the wrong answers through the one place every reader asks", () => {
    expect(
      problemsIn(
        RESEARCH_VAULT,
        { ...sample, designTargets: [] },
        { limits: startingLimits, records: {}, approvedWork: work }
      ).map(({ message }) => message)
    ).toEqual([NO_TARGET])
  })

  it("checks thousands of handoffs, targets and line values in linear time", () => {
    const count = 3000

    const handoffs = Array.from({ length: count }, (_, index) => ({
      id: `HND-${index + 1}`,
      title: `Handoff ${index + 1}`,
      becomes: index % 2 === 0 ? NEW_LINE : PRODUCT,
      buildsOn: "",
    }))

    const designTargets = Array.from({ length: count }, (_, index) => ({
      for: `HND-${index + 1}`,
      parameter: `Param ${index + 1}`,
      comparison: "At least",
      target: "10",
      unit: "kg",
    }))

    const lineBasis = [
      ...Array.from({ length: count }, (_, index) => ({
        for: `HND-${index + 1}`,
        parameter: RAW_FEED_RATE,
        value: "500",
      })),
      // One duplicate parameter on the first new-line handoff.
      {
        for: "HND-1",
        parameter: RAW_FEED_RATE,
        value: "600",
      },
    ]

    // Drop the last new-line handoff's feed rate so becomesProblems catches it.
    const missingIndex = count - 2

    const trimmedLineBasis = lineBasis.filter(
      (row) => row.for !== `HND-${missingIndex + 1}`
    )

    const started = performance.now()

    const errors = researchVaultProblems(
      {
        ...sample,
        handoffs,
        designTargets,
        lineBasis: trimmedLineBasis,
      },
      { approvedWork: work }
    )

    const elapsedMs = performance.now() - started

    expect(elapsedMs).toBeLessThan(2000)
    expect(errors).toEqual([
      {
        field: "handoffs",
        row: missingIndex,
        column: "becomes",
        message: NO_FEED_RATE,
      },
      {
        field: "lineBasis",
        row: trimmedLineBasis.length - 1,
        column: "parameter",
        message: THERE_ALREADY,
      },
    ])
  })
})
