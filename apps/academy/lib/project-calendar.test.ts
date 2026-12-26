import { describe, expect, it } from "vitest"

import {
  calendarWarnings,
  proposedDates,
  weeksText,
  withStarts,
} from "./project-calendar"

const START = "2027-01-04"

const dated = (targets: string[]) =>
  targets.map((target, index) => ({ number: index + 1, target }))

describe("the proposed target dates", () => {
  it.each([
    [
      "product design, the sheet's dates",
      "2027-04-26",
      7,
      ["01-18", "02-01", "02-15", "03-01", "03-15", "04-05", "04-26"],
    ],
    [
      "product design to 15 April",
      "2027-04-15",
      7,
      ["01-15", "01-29", "02-11", "02-24", "03-08", "03-26", "04-15"],
    ],
    [
      "improving a process",
      "2027-03-29",
      5,
      ["01-18", "02-01", "02-15", "03-08", "03-29"],
    ],
  ])("%s", (_name, defence, phases, expected) => {
    expect(proposedDates({ start: START, defence, phases })).toEqual(
      expected.map((day) => `2027-${day}`)
    )
  })

  it("ends on the defence, a weekend or not", () => {
    // A Sunday.
    expect(
      proposedDates({ start: START, defence: "2027-04-25", phases: 7 }).at(-1)
    ).toBe("2027-04-25")
  })
})

describe("the weeks of a phase", () => {
  const weeks = (targets: string[]) =>
    withStarts(START, dated(targets)).map((phase) =>
      weeksText({ ...phase, calendarStart: START })
    )

  it("are the sheet's on the sheet's dates", () => {
    expect(
      weeks(proposedDates({ start: START, defence: "2027-04-26", phases: 7 }))
    ).toEqual([
      "Weeks 1–2",
      "Weeks 3–4",
      "Weeks 5–6",
      "Weeks 7–8",
      "Weeks 9–10",
      "Weeks 11–13",
      "Weeks 14–16",
    ])
  })

  it("read as one week inside one, and as nothing without a date", () => {
    expect(weeks(["2027-01-18", "2027-01-25", "", "2027-02-10"])).toEqual([
      "Weeks 1–2",
      "Week 3",
      undefined,
      undefined,
    ])
  })
})

describe("what does not fit", () => {
  const warn = (more: Partial<Parameters<typeof calendarWarnings>[0]> = {}) =>
    calendarWarnings({
      start: START,
      defence: "2027-04-26",
      weeks: 16,
      phases: [],
      ...more,
    })

  it("says nothing on the sheet's dates, or without a start date", () => {
    const phases = dated(
      proposedDates({ start: START, defence: "2027-04-26", phases: 7 })
    )

    expect(warn({ phases })).toEqual([])
    expect(warn({ start: "", weeks: 32 })).toEqual([])
  })

  it("warns that the semester ends after the defence", () => {
    expect(warn({ defence: "2027-04-15" })).toEqual([
      "The 16 weeks end on 26 Apr 2027, after the defence on 15 Apr 2027.",
    ])
  })

  it("warns of a phase shorter than 7 days, and not of one of 7", () => {
    expect(
      warn({ phases: dated(["2027-01-11", "2027-01-17", "2027-02-01"]) })
    ).toEqual(["P2 has less than a week."])
  })

  it("warns that the last phase ends after the defence", () => {
    expect(warn({ phases: dated(["2027-04-26"]) })).toEqual([])
    expect(warn({ phases: dated(["2027-04-27"]) })).toEqual([
      "The last phase ends after the defence.",
    ])
  })
})
