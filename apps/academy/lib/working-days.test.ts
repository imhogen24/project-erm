import { describe, expect, it } from "vitest"

import {
  isReminderTime,
  lastReminderAfter,
  remindersDue,
  waitedText,
  workingDaysWaited,
} from "./working-days"

describe("the working days a request has waited", () => {
  it.each([
    ["Mon 4 Jan", "2027-01-04", "Mon 4 Jan", "2027-01-04", 0],
    ["Mon 4 Jan", "2027-01-04", "Fri 8 Jan", "2027-01-08", 4],
    ["Mon 4 Jan", "2027-01-04", "Mon 11 Jan", "2027-01-11", 5],
    ["Sat 9 Jan", "2027-01-09", "Fri 15 Jan", "2027-01-15", 5],
    ["Fri 8 Jan", "2027-01-08", "Sun 10 Jan", "2027-01-10", 0],
  ])("asked %s (%s), on %s (%s), are %i", (_a, asked, _b, today, days) => {
    // Whatever the hour of either.
    expect(
      workingDaysWaited(
        new Date(`${asked}T23:59:00Z`),
        new Date(`${today}T00:01:00Z`)
      )
    ).toBe(days)
    expect(
      workingDaysWaited(
        new Date(`${asked}T00:01:00Z`),
        new Date(`${today}T23:59:00Z`)
      )
    ).toBe(days)
  })
})

describe("the wait in words", () => {
  it.each([
    ["2027-01-04", "2027-01-04", "Today"],
    ["2027-01-04", "2027-01-05", "1 working day"],
    ["2027-01-04", "2027-01-08", "4 working days"],
    // Asked on a Friday and read on the Sunday is not today.
    ["2027-01-08", "2027-01-10", "0 working days"],
    ["2027-01-08", "2027-01-11", "1 working day"],
  ])("asked %s, on %s, is %s", (asked, today, words) => {
    expect(
      waitedText(new Date(`${asked}T01:00:00Z`), new Date(`${today}T23:00:00Z`))
    ).toBe(words)
  })
})

describe("the reminders due", () => {
  it("are none, one from 2 working days, and two from 4", () => {
    expect([0, 1, 2, 3, 4, 5].map(remindersDue)).toEqual([0, 0, 1, 1, 2, 2])
  })

  it("go for the last of the days that passed, so what was missed is skipped", () => {
    expect([0, 1, 2, 3, 4, 5].map(lastReminderAfter)).toEqual([
      undefined,
      undefined,
      2,
      2,
      4,
      4,
    ])
  })

  it.each([
    ["Fri 8 Jan, 8:59", "2027-01-08T08:59:59Z", false],
    ["Fri 8 Jan, 9:00", "2027-01-08T09:00:00Z", true],
    ["Fri 8 Jan, 23:59", "2027-01-08T23:59:00Z", true],
    ["Sat 9 Jan, 9:00", "2027-01-09T09:00:00Z", false],
    ["Sun 10 Jan, 9:00", "2027-01-10T09:00:00Z", false],
    ["Mon 11 Jan, 9:00", "2027-01-11T09:00:00Z", true],
  ])("may go on %s: %s is %s", (_day, now, may) => {
    expect(isReminderTime(new Date(now))).toBe(may)
  })
})
