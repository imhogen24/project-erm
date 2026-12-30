import { describe, expect, it } from "vitest"

import { placeOn, semesterOf, spanOn, weeksOn } from "./semester"

const defence = "2027-04-15"

const semester = semesterOf({
  start: "2027-01-04",
  weeks: 16,
  defence,
  targets: ["2027-01-15", defence],
})!

describe("the semester as one line", () => {
  it("runs to the end of its weeks, or to a later defence or target date", () => {
    expect(semester.days).toBe(16 * 7)

    const days = (later: { defence?: string; targets?: string[] }) =>
      semesterOf({
        start: "2027-01-04",
        weeks: 2,
        defence: "2027-01-11",
        targets: [],
        ...later,
      })!.days

    expect(days({})).toBe(14)
    expect(days({ defence: "2027-02-04" })).toBe(31)
    expect(days({ targets: ["", "2027-01-24"] })).toBe(20)
  })

  it("is not there before a start date is picked", () => {
    expect(
      semesterOf({ start: "", weeks: 16, defence, targets: [] })
    ).toBeUndefined()
  })

  it("puts a phase between its start and its target date", () => {
    expect(
      spanOn(semester, { start: "2027-01-04", target: "2027-01-18" })
    ).toEqual({ from: 0, to: 14 / 112 })
  })

  it("draws no phase without its dates, or one that ends before it starts", () => {
    expect(
      spanOn(semester, { start: "2027-01-04", target: "" })
    ).toBeUndefined()

    expect(
      spanOn(semester, { start: "2027-02-04", target: "2027-01-18" })
    ).toBeUndefined()
  })

  it("has no place for a day outside it", () => {
    expect(placeOn(semester, "2027-01-03")).toBeUndefined()
    expect(placeOn(semester, "2027-04-27")).toBeUndefined()
    expect(placeOn(semester, "2027-04-26")).toBe(1)
  })

  it("names at most six of its weeks, the first among them", () => {
    const named = weeksOn(semester).filter(({ isNamed }) => isNamed)

    expect(named.map(({ number }) => number)).toEqual([1, 4, 7, 10, 13, 16])
    expect(weeksOn(semester)).toHaveLength(16)
  })
})
