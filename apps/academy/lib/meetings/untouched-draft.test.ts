import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { formOf } from "@/lib/minutes/forms"

import { isUntouchedDraft } from "./untouched-draft"

const ama = "7b0f7a52-5a55-4a29-8a3e-0d4c2b7f1a01"

const kofi = "7b0f7a52-5a55-4a29-8a3e-0d4c2b7f1a02"

const meeting = {
  title: "P1 specification review",
  date: "2027-01-12",
  startsAt: "10:00",
  endsAt: "11:00",
  timeZone: "Africa/Accra",
  facilitatorId: ama,
  noteTakerId: ama,
}

const row = (name: string, more: JsonObject = {}) => ({
  name,
  role: "Design Lead",
  ...more,
})

const asMade: JsonObject = {
  title: meeting.title,
  date: meeting.date,
  start: "10:00",
  end: "11:00",
  zone: "Africa/Accra",
  facilitator: ama,
  noteTaker: ama,
  recordingAgreed: false,
  attendance: [row(ama), row(kofi)],
  decisions: [],
  parked: [],
  tasks: [],
  lastTask: 0,
}

const isUntouched = (
  change: JsonObject = {},
  code: Parameters<typeof formOf>[0] = "MIN_TECH_REVIEW"
) =>
  isUntouchedDraft({
    form: formOf(code),
    values: { ...asMade, ...change },
    meeting,
    invited: [kofi, ama],
  })

describe("isUntouchedDraft", () => {
  it("is as the app made it", () => {
    expect(isUntouched()).toBe(true)
  })

  it.each([
    ["another title", { title: "Another" }],
    ["no title", { title: "" }],
    ["another date", { date: "2027-01-13" }],
    ["another start", { start: "09:00" }],
    ["another end", { end: "12:00" }],
    ["another zone", { zone: "Europe/Berlin" }],
    ["another facilitator", { facilitator: kofi }],
    ["another note taker", { noteTaker: kofi }],
    ["a recording link", { recordingLink: "https://rec.example/1" }],
    ["a recording everyone agreed to", { recordingAgreed: true }],
    ["a guest", { attendance: [row(ama), row(kofi), row("Mr. Owusu")] }],
    ["a guest in someone's place", { attendance: [row(ama), row("Kofi")] }],
    ["somebody taken off", { attendance: [row(ama)] }],
    [
      "somebody marked",
      { attendance: [row(ama, { attendance: "Present" }), row(kofi)] },
    ],
    ["a note", { attendance: [row(ama), row(kofi, { notes: "Late" })] }],
    ["a decision", { decisions: [{ id: "DEC-01", decision: "Two drums" }] }],
    ["a parked topic", { parked: [{ id: "PRK-01", topic: "Cost" }] }],
    ["a task", { tasks: [{ id: "ACT-01", action: "Order", status: "Open" }] }],
    ["a row of its own part", { items: [{ id: "X-01", item: "Drum" }] }],
  ] satisfies [string, JsonObject][])("is touched with %s", (_, change) => {
    expect(isUntouched(change)).toBe(false)
  })

  it("reads a text after the table of its own part", () => {
    expect(isUntouched({}, "MIN_DISCOVERY")).toBe(true)
    expect(isUntouched({ teamNext: "Visit the lab" }, "MIN_DISCOVERY")).toBe(
      false
    )
  })

  it("is still untouched with rows nobody wrote in", () => {
    expect(
      isUntouched({
        items: [{ id: "X-01" }],
        lastRow: 1,
        tasks: [{ id: "ACT-01", status: "Open" }],
        lastTask: 1,
      })
    ).toBe(true)
  })
})
