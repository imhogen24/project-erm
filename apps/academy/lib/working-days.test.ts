import { describe, expect, it } from "vitest"

import { workingDaysWaited } from "./working-days"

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
