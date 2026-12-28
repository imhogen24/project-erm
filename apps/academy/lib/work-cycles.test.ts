import { describe, expect, it } from "vitest"

import { cycleOf, cyclesOf, semesterOf } from "./work-cycles"

const start = "2027-01-04"

const FULL = { start, end: "2027-04-26" }

describe("the cycles of a calendar", () => {
  it("are two weeks each, one ending on the day the next begins", () => {
    const cycles = cyclesOf(FULL)

    expect(cycles).toHaveLength(8)
    expect(cycles.slice(0, 5)).toEqual([
      { number: 1, weeks: "Weeks 1–2", from: "2027-01-04", to: "2027-01-18" },
      { number: 2, weeks: "Weeks 3–4", from: "2027-01-18", to: "2027-02-01" },
      { number: 3, weeks: "Weeks 5–6", from: "2027-02-01", to: "2027-02-15" },
      { number: 4, weeks: "Weeks 7–8", from: "2027-02-15", to: "2027-03-01" },
      { number: 5, weeks: "Weeks 9–10", from: "2027-03-01", to: "2027-03-15" },
    ])
  })

  it.each([
    ["2027-04-26", "Weeks 15–16"],
    ["2027-04-15", "Week 15"],
  ])("end with the last target date, %s, in %s", (end, weeks) => {
    const cycles = cyclesOf({ start, end })

    expect(cycles).toHaveLength(8)
    expect(cycles.at(-1)).toEqual({
      number: 8,
      weeks,
      from: "2027-04-12",
      to: end,
    })
  })
})

describe("the cycle of a day", () => {
  it.each([
    ["2026-12-01", 1],
    ["2027-01-04", 1],
    ["2027-01-18", 1],
    ["2027-01-19", 2],
    ["2027-04-05", 7],
    ["2027-04-26", 8],
    ["2027-06-01", 8],
  ])("%s is %i", (day, cycle) => {
    expect(cycleOf(FULL, day)).toBe(cycle)
  })
})

describe("the semester", () => {
  it("ends on the target date of the last phase", () => {
    expect(
      semesterOf(start, [{ target: "2027-01-18" }, { target: "2027-04-26" }])
    ).toEqual(FULL)
  })

  it("is not there without a start or a target date", () => {
    expect(semesterOf(undefined, [{ target: "2027-01-18" }])).toBeUndefined()
    expect(semesterOf(start, [{ target: "" }])).toBeUndefined()
  })
})
