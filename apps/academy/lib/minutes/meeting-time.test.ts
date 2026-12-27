import { describe, expect, it } from "vitest"

import { allZones, dayIn, momentOf, zoneOr } from "./meeting-time"

describe("the moment of a meeting", () => {
  it.each([
    ["Africa/Accra", "2026-11-28T11:00:00.000Z"],
    ["America/New_York", "2026-11-28T16:00:00.000Z"],
    ["Asia/Kolkata", "2026-11-28T05:30:00.000Z"],
    ["Pacific/Kiritimati", "2026-11-27T21:00:00.000Z"],
  ])("in %s", (zone, moment) => {
    expect(
      momentOf({ date: "2026-11-28", time: "11:00", zone })?.toISOString()
    ).toBe(moment)
  })

  it("follows the clocks as they change", () => {
    const at = (date: string) =>
      momentOf({ date, time: "12:00", zone: "Europe/London" })?.toISOString()

    expect(at("2027-03-27")).toBe("2027-03-27T12:00:00.000Z")
    expect(at("2027-03-28")).toBe("2027-03-28T11:00:00.000Z")
  })

  it.each([
    { date: null, time: "11:00", zone: "UTC" },
    { date: "2026-11-28", time: null, zone: "UTC" },
    { date: "2026-11-28", time: "11:00", zone: "Mars/Base" },
  ])("is none for %j", (at) => {
    expect(momentOf(at)).toBeUndefined()
  })
})

describe("the zones", () => {
  it("are the world's, with Ghana's for one that is unknown", () => {
    expect(allZones()).toEqual(
      expect.arrayContaining(["Africa/Accra", "Asia/Tokyo", "UTC"])
    )
    expect(zoneOr("Asia/Tokyo")).toBe("Asia/Tokyo")
    expect([zoneOr(undefined), zoneOr(""), zoneOr("Mars/Base")]).toEqual(
      Array.from({ length: 3 }, () => "Africa/Accra")
    )
  })

  it("say which day it is there", () => {
    const at = new Date("2026-11-28T23:30:00Z")

    expect(dayIn(at, "Africa/Accra")).toBe("2026-11-28")
    expect(dayIn(at, "Asia/Tokyo")).toBe("2026-11-29")
  })
})
