import { describe, expect, it } from "vitest"

import { emailsAfter, type MeetingDetails } from "./after-change"

const meeting: MeetingDetails = {
  title: "P1 specification review",
  date: "2027-01-12",
  startsAt: "10:00",
  endsAt: "11:00",
  timeZone: "Africa/Accra",
  where: "online",
  link: "https://meet.example/p1",
  place: null,
  agenda: "",
}

const were = ["ama", "kofi", "yaw"]

const nobody = { updated: [], invited: [], takenOff: [] }

describe("emailsAfter", () => {
  it.each([
    { title: "Another" },
    { date: "2027-01-13" },
    { startsAt: "09:00" },
    { endsAt: "12:00" },
    { timeZone: "Europe/Berlin" },
    { where: "in_person" },
    { link: "https://meet.example/other" },
    { place: "Mechanical lab 2" },
    { agenda: "Check every number." },
  ] satisfies Partial<MeetingDetails>[])(
    "sends an update, an invitation and a cancellation after %o",
    (change) => {
      expect(
        emailsAfter({
          before: meeting,
          after: { ...meeting, ...change },
          were,
          are: ["ama", "kofi", "mina"],
        })
      ).toEqual({
        updated: ["ama", "kofi"],
        invited: ["mina"],
        takenOff: ["yaw"],
      })
    }
  )

  it("sends those who stay nothing when only the people changed", () => {
    expect(
      emailsAfter({
        before: meeting,
        after: { ...meeting },
        were,
        are: ["ama", "mina"],
      })
    ).toEqual({ updated: [], invited: ["mina"], takenOff: ["kofi", "yaw"] })
  })

  it("sends nothing when nothing changed", () => {
    expect(
      emailsAfter({ before: meeting, after: { ...meeting }, were, are: were })
    ).toEqual(nobody)
  })
})
