import type { JsonObject } from "@imhogen/engine/db/schema"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import { sampleCycles } from "@/scripts/db/seed-brief"
import { CYCLE_PLAN } from "@/lib/tool-id"

import { planTotals, startingCycles, weekProblems } from "./cycle-plan"
import { proposedDates } from "./project-calendar"

type Weeks = [startWeek?: number, endWeek?: number, hours?: number]

const planOf = (...weeks: Weeks[]): JsonObject => ({
  cycles: weeks.map(([startWeek, endWeek, hours]) => ({
    startWeek: startWeek ?? null,
    endWeek: endWeek ?? null,
    hours: hours ?? null,
  })),
})

const durations = (plan: JsonObject) =>
  z
    .array(z.object({ duration: z.string() }))
    .parse(computedCells(getTool(CYCLE_PLAN)!.fields, plan).cycles)
    .map(({ duration }) => duration)

describe("the duration of a cycle", () => {
  it("counts both weeks, as the sheet has it", () => {
    expect(durations(sampleCycles)).toEqual(["2", "3", "3", "3", "5"])
  })

  it.each<[number | undefined, number | undefined, string]>([
    [1, 2, "2"],
    [12, 16, "5"],
    [12, 15, "4"],
    [3, 3, "1"],
    [undefined, 2, ""],
    [1, undefined, ""],
    [5, 4, ""],
  ])("from %s to %s is %j", (start, end, duration) => {
    expect(durations(planOf([start, end]))).toEqual([duration])
  })
})

describe("the totals of the plan", () => {
  it("are the sheet's: 1, 16, 16 and 194", () => {
    expect(planTotals(sampleCycles)).toEqual({
      firstWeek: "1",
      lastWeek: "16",
      totalWeeks: "16",
      totalHours: "194",
    })
  })

  it("take the lowest start and the highest end, with free weeks between", () => {
    expect(planTotals(planOf([4, 5, 0.1], [2, 3, 0.2], [9, 12]))).toEqual({
      firstWeek: "2",
      lastWeek: "12",
      totalWeeks: "11",
      totalHours: "0.3",
    })
  })

  it("have no number of weeks while a cycle ends before it starts", () => {
    expect(planTotals(planOf([1, 2, 24], [12, 11, 48]))).toEqual({
      firstWeek: "1",
      lastWeek: "11",
      totalWeeks: "",
      totalHours: "72",
    })
  })

  it("are empty while there is nothing to add up", () => {
    const empty = {
      firstWeek: "",
      lastWeek: "",
      totalWeeks: "",
      totalHours: "",
    }

    expect(planTotals({})).toEqual(empty)
    expect(planTotals(planOf([], []))).toEqual(empty)
    expect(planTotals(planOf([3]))).toEqual({ ...empty, firstWeek: "3" })
  })
})

describe("what is wrong with the weeks", () => {
  it("is nothing in the sheet's sample, with free weeks, or in a shared week", () => {
    expect(weekProblems(sampleCycles)).toEqual([])
    expect(weekProblems(planOf([1, 2], [2, 3], [7, 7]))).toEqual([])
    expect(weekProblems(planOf([1], [undefined, 3], []))).toEqual([])
  })

  it("names an end before its start", () => {
    expect(weekProblems(planOf([3, 2]))).toEqual([
      {
        field: "cycles",
        row: 0,
        column: "endWeek",
        message: "The end week cannot be before the start week.",
      },
    ])
  })

  it("names a cycle that starts before the one above ends", () => {
    expect(weekProblems(planOf([1, 4], [3, 5], [4, 6]))).toEqual([
      {
        field: "cycles",
        row: 1,
        column: "startWeek",
        message: "CATK2 cannot start before CATK1 ends.",
      },
      {
        field: "cycles",
        row: 2,
        column: "startWeek",
        message: "CATK3 cannot start before CATK2 ends.",
      },
    ])
  })

  it.each([0, -1, 1.5])("takes no week %s", (week) => {
    expect(weekProblems(planOf([week, 4]))).toMatchObject([
      { column: "startWeek", message: "Enter a whole number from 1." },
    ])
    expect(weekProblems(planOf([undefined, week]))).toMatchObject([
      { column: "endWeek", message: "Enter a whole number from 1." },
    ])
  })
})

describe("the weeks a new plan starts with", () => {
  const dates = Object.fromEntries(
    proposedDates({
      start: "2027-01-04",
      defence: "2027-04-26",
      phases: 7,
    }).map((date, index) => [index + 1, date])
  )

  it("are those of each cycle's phases in the calendar", () => {
    expect(startingCycles({ startDate: "2027-01-04", dates })).toEqual([
      { startWeek: 1, endWeek: 2 },
      { startWeek: 3, endWeek: 4 },
      { startWeek: 5, endWeek: 6 },
      { startWeek: 7, endWeek: 10 },
      { startWeek: 11, endWeek: 16 },
    ])
  })

  it("are never wrong from the start", () => {
    expect(
      weekProblems({
        cycles: startingCycles({ startDate: "2027-01-04", dates }),
      })
    ).toEqual([])
  })

  it("leave out what the calendar does not say", () => {
    expect(
      startingCycles({ startDate: "2027-01-04", dates: { 1: "2027-01-18" } })
    ).toEqual([{ startWeek: 1, endWeek: 2 }, {}, {}, {}, {}])
  })
})
