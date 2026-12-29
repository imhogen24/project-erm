import { describe, expect, it } from "vitest"

import {
  endOf,
  lengthOf,
  startOf,
  statusOf,
  upcomingAndPast,
  whenText,
  whereText,
} from "./meeting"

const meeting = {
  date: "2026-12-18",
  startsAt: "10:00",
  endsAt: "11:00",
  timeZone: "Africa/Accra",
}

describe("the moment", () => {
  it.each([
    ["2026-12-18", "10:00", "Africa/Accra", "2026-12-18T10:00:00.000Z"],
    ["2027-03-02", "10:00", "Europe/Berlin", "2027-03-02T09:00:00.000Z"],
  ])("%s %s in %s starts at %s", (date, startsAt, timeZone, utc) => {
    expect(
      startOf({ date, startsAt, endsAt: "11:00", timeZone })?.toISOString()
    ).toBe(utc)
  })

  it("ends its length after its start", () => {
    expect(lengthOf(meeting)).toBe(60)
    expect(endOf(meeting)?.toISOString()).toBe("2026-12-18T11:00:00.000Z")
  })
})

describe("the status", () => {
  it.each([
    ["planned", "2026-12-18T09:59:59Z", "planned"],
    ["planned", "2026-12-18T10:00:00Z", "not_confirmed"],
    ["planned", "2026-12-19T10:00:00Z", "not_confirmed"],
    ["confirmed", "2026-12-18T09:00:00Z", "confirmed"],
    ["confirmed", "2026-12-18T10:59:59Z", "confirmed"],
    ["confirmed", "2026-12-18T11:00:00Z", "took_place"],
    ["cancelled", "2026-12-18T09:59:59Z", "cancelled"],
    ["cancelled", "2026-12-18T10:30:00Z", "cancelled"],
    ["cancelled", "2026-12-18T11:00:00Z", "cancelled"],
  ] as const)("%s at %s is %s", (state, now, status) => {
    expect(statusOf({ ...meeting, state }, new Date(now))).toBe(status)
  })

  it("follows the zone of the meeting", () => {
    expect(
      statusOf(
        { ...meeting, timeZone: "Europe/Berlin", state: "planned" },
        new Date("2026-12-18T09:00:00Z")
      )
    ).toBe("not_confirmed")
  })
})

it("lists what is to come soonest first and the rest newest first, by their moment", () => {
  const at = (id: string, date: string, timeZone = "Africa/Accra") => ({
    ...meeting,
    id,
    date,
    timeZone,
  })

  const { upcoming, past } = upcomingAndPast(
    [
      at("later", "2026-12-20"),
      at("old", "2026-12-01"),
      // 10:00 in Tokyo is 01:00 in Accra, so it is over.
      at("tokyo", "2026-12-18", "Asia/Tokyo"),
      at("going on", "2026-12-18"),
    ],
    new Date("2026-12-18T10:30:00Z")
  )

  expect(upcoming.map(({ id }) => id)).toEqual(["going on", "later"])
  expect(past.map(({ id }) => id)).toEqual(["tokyo", "old"])
})

it("reads as people say it", () => {
  expect(whenText(meeting)).toBe("18 Dec 2026, 10:00 - 11:00 (Africa/Accra)")
  expect(whereText({ place: null })).toBe("Online")
  expect(whereText({ place: "Mechanical lab 2" })).toBe("Mechanical lab 2")
})
