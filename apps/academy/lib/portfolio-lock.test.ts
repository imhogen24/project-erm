import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { ABOVE_ZERO } from "@/lib/calculations"
import {
  tableOf,
  type ApprovedPhaseWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import { liveValues } from "@/lib/live-values"
import {
  NOT_A_PDF,
  OVER,
  WITHIN,
  checklistOf,
  estimateOf,
  everyPhaseLogged,
  hoursTotals,
  lockProblems,
  varianceOf,
} from "@/lib/portfolio-lock"
import { startingLimits } from "@/lib/project-limits"
import { CYCLE_PLAN, PORTFOLIO_LOCK } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleCycles } from "@/samples/brief"
import { sampleHours } from "@/scripts/db/lock-answers"
import { portfolioLock } from "@/workbooks/02G/portfolio-lock"
import { DELIVERABLE_PHASES } from "@/workbooks/02G/parity-tables"

const slides = "file:00000000-0000-4000-8000-0000000007e3"

const approved = (
  sixth: Partial<ApprovedPhaseWork> = {},
  more: Partial<LastPhaseApproved> = {}
): LastPhaseApproved => ({
  phases: DELIVERABLE_PHASES.map(({ workbook, phase, gate }) => ({
    workbook,
    name: phase,
    gate,
    version: 1,
    state: "approved" as const,
    isThesisOnly: false,
    hasOpenMark: false,
    ...(workbook === "02F" && sixth),
  })),
  records: { [CYCLE_PLAN]: sampleCycles },
  ...more,
})

const withRow = (index: number, cells: JsonObject): JsonObject => ({
  slides,
  hours: sampleHours.map((row, at) =>
    at === index ? { ...row, ...cells } : row
  ),
})

const checked = (values: JsonObject | undefined) =>
  everyPhaseLogged.run({
    records: { [PORTFOLIO_LOCK]: values },
    limits: startingLimits,
  })

describe("the closing checklist", () => {
  const waits = "At final approval"

  it("says what is open and what waits for the final approval", () => {
    expect(checklistOf({ slides }, approved())).toEqual([
      "Done",
      waits,
      waits,
      waits,
      "Optional",
    ])
    expect(checklistOf({}, approved())).toEqual([
      "Done",
      waits,
      "Open",
      waits,
      "Optional",
    ])
  })

  it("has ARC-01 Done exactly when G-7.1 passes", () => {
    const first = (sixth: Partial<ApprovedPhaseWork>) =>
      checklistOf({ slides }, approved(sixth))[0]

    expect(first({ state: "open" })).toBe("Open")
    expect(first({ hasOpenMark: true })).toBe("Open")
    expect(first({ state: "approved_thesis_only", isThesisOnly: true })).toBe(
      "Done"
    )
    expect(checklistOf({ slides }, undefined)[0]).toBe("Open")
  })

  it("takes a link for no slides, as it does not stay with the project", () => {
    expect(checklistOf({ slides: "https://x.example" }, approved())[2]).toBe(
      "Open"
    )
  })

  it("is Done four times and Optional once after the final approval", () => {
    expect(
      checklistOf({}, approved({ state: "open" }, { isFinished: true }))
    ).toEqual(["Done", "Done", "Done", "Done", "Optional"])
  })
})

describe("the variance", () => {
  it.each([
    [12, 13.5, "+1.5", "+12.5%"],
    [14, 15, "+1", "+7.1%"],
    [18, 17.5, "-0.5", "-2.8%"],
    [16, 19, "+3", "+18.8%"],
    [15, 14.5, "-0.5", "-3.3%"],
    [19, 21, "+2", "+10.5%"],
    [94, 100.5, "+6.5", "+6.9%"],
    [10, 10, "0", "0%"],
    [10, 11, "+1", "+10.0%"],
    [10, undefined, "-", "-"],
    [undefined, 10, "-", "-"],
  ])("of %s and %s is %s and %s", (estimated, actual, hours, percent) => {
    expect(varianceOf({ estimated, actual })).toEqual({
      variance: hours,
      variancePercent: percent,
    })
  })
})

describe("the estimate", () => {
  it.each([
    [94, 100.5, WITHIN],
    [100, 115, WITHIN],
    [100, 115.1, OVER],
    [100, 85, WITHIN],
    [100, 84, OVER],
    // Whose difference is a little more than 15% as a computer adds it.
    [0.2, 0.23, WITHIN],
  ])("of %s against %s says %s", (estimated, actual, says) => {
    expect(estimateOf({ estimated, actual })).toBe(says)
  })
})

describe("the totals", () => {
  it("are those of the sheet", () => {
    expect(hoursTotals({ hours: sampleHours })).toEqual({
      estimatedHours: "94",
      actualHours: "100.5",
      varianceHours: "+6.5 h",
      variancePercent: "+6.9%",
      estimate: "Within 15%",
    })
  })

  it("compare only once every row has both numbers", () => {
    expect(hoursTotals(withRow(5, { actual: null }))).toEqual({
      estimatedHours: "94",
      actualHours: "79.5",
      varianceHours: "-",
      variancePercent: "-",
      estimate: "-",
    })
    expect(hoursTotals({})).toEqual({
      estimatedHours: "",
      actualHours: "",
      varianceHours: "-",
      variancePercent: "-",
      estimate: "-",
    })
  })

  it("say when the effort needs a look, which is no wrong answer", () => {
    const values = withRow(5, { actual: 40 })

    expect(hoursTotals(values).estimate).toBe("Over 15%: review the effort")
    expect(lockProblems(values)).toEqual([])
    expect(checked(values)).toEqual({ found: "6 of 6" })
  })
})

describe("what the plan had", () => {
  const planned = (plan: JsonObject | undefined) =>
    tableOf(
      liveValues(
        PORTFOLIO_LOCK,
        {},
        {
          limits: startingLimits,
          records: {},
          approvedWork: approved({}, { records: { [CYCLE_PLAN]: plan } }),
        }
      ),
      "hours"
    ).map((row) => row.planned)

  it("is by cycle, with the other phase of one that holds two", () => {
    expect(planned(sampleCycles)).toEqual([
      "CATK1: 24 h",
      "CATK2: 36 h",
      "CATK3: 42 h",
      "CATK4, with P5: 44 h",
      "CATK4, with P4: 44 h",
      "CATK5, with P7: 48 h",
    ])
  })

  it("is - without an approved plan", () => {
    expect(planned(undefined)).toEqual(["-", "-", "-", "-", "-", "-"])
  })
})

describe("G-7.4", () => {
  it("passes once every row is complete", () => {
    expect(checked(withRow(0, {}))).toEqual({ found: "6 of 6" })
    expect(everyPhaseLogged.needed(startingLimits)).toBe("6 of 6")
  })

  it.each([
    ["lesson", " "],
    ["note", ""],
    ["estimated", 0],
    ["actual", null],
    ["difficulty", ""],
  ])("names the phase whose %s is missing", (column, value) => {
    expect(checked(withRow(5, { [column]: value }))).toEqual({
      found: "5 of 6",
      problem: "Not complete: P6.",
    })
  })

  it("names five at most of a screen nobody started", () => {
    expect(checked(undefined)).toEqual({
      found: "0 of 6",
      problem: "Not complete: P1, P2, P3, P4, P5 and 1 more.",
    })
  })
})

describe("wrong answers", () => {
  const messages = (values: JsonObject) =>
    typedProblems(PORTFOLIO_LOCK, values, portfolioLock).map(
      ({ field, row, column, message }) => [field, row, column, message]
    )

  it("are hours that are not above 0, under their cell until corrected", () => {
    expect(messages(withRow(2, { estimated: 0, actual: -1 }))).toEqual([
      ["hours", 2, "estimated", ABOVE_ZERO],
      ["hours", 2, "actual", ABOVE_ZERO],
    ])
    expect(messages(withRow(2, { estimated: 0.5 }))).toEqual([])
  })

  it("are a link in place of the slides", () => {
    expect(messages({ slides: "https://x.example/slides" })).toEqual([
      ["slides", undefined, undefined, NOT_A_PDF],
    ])
    expect(messages({ slides })).toEqual([])
    expect(messages({})).toEqual([])
  })
})
