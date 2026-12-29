import { describe, expect, it } from "vitest"

import { addressOf, calendarFile, calendarFileType } from "./calendar-file"

describe("the calendar file", () => {
  const file = calendarFile({
    uid: "abc@erm.imhogen",
    sequence: 1,
    start: new Date("2026-11-17T14:00:00Z"),
    minutes: 40,
    summary: "IMHOGEN discovery meeting: Boiler, skid; v2",
    description: "First line\nSecond line",
    location: "https://meet.google.com/zpr-zhib-amp",
    link: "https://meet.google.com/zpr-zhib-amp",
    app: "ERM",
    organizer: { name: "IMHOGEN", email: "noreply@imhogen.com" },
    asksReply: true,
    attendees: [{ name: "Kwaku Ampofo", email: "kwaku.ampofo@temafoods.test" }],
    now: new Date("2026-11-12T09:00:00Z"),
  })

  it("is a meeting request with the start, the end and the attendees", () => {
    expect(file).toContain("METHOD:REQUEST")
    expect(file).toContain("UID:abc@erm.imhogen")
    expect(file).toContain("SEQUENCE:1")
    expect(file).toContain("DTSTART:20261117T140000Z")
    expect(file).toContain("DTEND:20261117T144000Z")
    expect(file).toContain("mailto:kwaku.ampofo@temafoods.test")
  })

  it("quotes a name with a comma, and folds by bytes without splitting a character", () => {
    const named = calendarFile({
      uid: "abc@erm.imhogen",
      sequence: 0,
      start: new Date("2026-11-17T14:00:00Z"),
      minutes: 30,
      summary: "Meeting",
      description: `${"a".repeat(62)}🙂🙂🙂`,
      location: "Accra",
      app: "ERM",
      organizer: { name: "IMHOGEN", email: "noreply@imhogen.com" },
      asksReply: true,
      attendees: [{ name: "Doe, Jane", email: "jane@example.com" }],
      now: new Date("2026-11-12T09:00:00Z"),
    })

    expect(named).toContain('CN="Doe, Jane"')

    for (const line of named.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }

    expect(named.replace(/\r\n /g, "")).toContain("🙂🙂🙂")
  })

  it("escapes commas, semicolons and line breaks, and folds long lines", () => {
    expect(file).toContain(
      "SUMMARY:IMHOGEN discovery meeting: Boiler\\, skid\\; v2"
    )
    expect(file).toContain("DESCRIPTION:First line\\nSecond line")

    for (const line of file.split("\r\n")) {
      expect(line.length).toBeLessThanOrEqual(75)
    }
  })
})

// What the ERM has always sent, to the byte. A calendar that has the meeting already
// must read the next version as the same one.
it("writes the ERM's invite as before", () => {
  expect(
    calendarFile({
      uid: "abc@erm.imhogen",
      sequence: 1,
      start: new Date("2026-11-17T14:00:00Z"),
      minutes: 40,
      summary: "Meeting",
      description: "First line",
      location: "Accra",
      link: "https://meet.example/a",
      app: "ERM",
      organizer: { name: "IMHOGEN", email: "noreply@imhogen.com" },
      attendees: [{ name: "Kwaku", email: "k@example.com" }],
      asksReply: true,
      now: new Date("2026-11-12T09:00:00Z"),
    })
  ).toBe(
    [
      "BEGIN:VCALENDAR",
      "PRODID:-//IMHOGEN//ERM//EN",
      "VERSION:2.0",
      "CALSCALE:GREGORIAN",
      "METHOD:REQUEST",
      "BEGIN:VEVENT",
      "UID:abc@erm.imhogen",
      "SEQUENCE:1",
      "DTSTAMP:20261112T090000Z",
      "DTSTART:20261117T140000Z",
      "DTEND:20261117T144000Z",
      "SUMMARY:Meeting",
      "DESCRIPTION:First line",
      "LOCATION:Accra",
      "URL:https://meet.example/a",
      "ORGANIZER;CN=IMHOGEN:mailto:noreply@imhogen.com",
      'ATTENDEE;CN="Kwaku";ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:ma',
      " ilto:k@example.com",
      "STATUS:CONFIRMED",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n")
  )
})

it("names another app and organizer, and asks for no reply", () => {
  const file = calendarFile({
    uid: "abc@academy.imhogen",
    sequence: 0,
    start: new Date("2026-11-17T14:00:00Z"),
    minutes: 40,
    summary: "Meeting",
    description: "",
    location: "Online",
    app: "Academy",
    organizer: { name: "IMHOGEN Academy", email: "noreply@imhogen.com" },
    attendees: [{ name: "Kwaku", email: "k@example.com" }],
    asksReply: false,
    now: new Date("2026-11-12T09:00:00Z"),
  }).replaceAll("\r\n ", "")

  expect(file).toContain("PRODID:-//IMHOGEN//Academy//EN")
  expect(file).toContain(
    'ORGANIZER;CN="IMHOGEN Academy":mailto:noreply@imhogen.com'
  )
  expect(file).toContain("RSVP=FALSE:mailto:k@example.com")
  expect(file).not.toContain("RSVP=TRUE")
})

it("takes a meeting out of a calendar", () => {
  const event = {
    uid: "abc@academy.imhogen",
    sequence: 3,
    start: new Date("2026-11-17T14:00:00Z"),
    minutes: 40,
    summary: "Meeting",
    description: "",
    location: "Online",
    app: "Academy",
    organizer: { name: "IMHOGEN Academy", email: "noreply@imhogen.com" },
    attendees: [{ name: "Kwaku", email: "k@example.com" }],
    asksReply: false,
    now: new Date("2026-11-12T09:00:00Z"),
  }

  const lines = calendarFile({ ...event, method: "CANCEL" }).split("\r\n")

  expect(lines).toEqual(
    expect.arrayContaining([
      "METHOD:CANCEL",
      "STATUS:CANCELLED",
      "UID:abc@academy.imhogen",
      "SEQUENCE:3",
    ])
  )
  // Nothing else in it differs from an invite.
  expect(
    lines.map((line) =>
      line
        .replace("METHOD:CANCEL", "METHOD:REQUEST")
        .replace("STATUS:CANCELLED", "STATUS:CONFIRMED")
    )
  ).toEqual(calendarFile(event).split("\r\n"))
})

it("names the same method in the type of the attachment", () => {
  expect(calendarFileType()).toBe(
    "text/calendar; method=REQUEST; charset=UTF-8"
  )
  expect(calendarFileType("CANCEL")).toBe(
    "text/calendar; method=CANCEL; charset=UTF-8"
  )
})

it("takes the address out of a sender", () => {
  expect(addressOf("IMHOGEN <noreply@imhogen.com>")).toBe("noreply@imhogen.com")
  expect(addressOf(" noreply@imhogen.com ")).toBe("noreply@imhogen.com")
})
