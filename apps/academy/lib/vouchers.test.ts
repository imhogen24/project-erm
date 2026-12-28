import { describe, expect, it } from "vitest"

import { makeCode } from "@/server/vouchers/make-code"

import { appLinks } from "./menu-links"
import { teamRoles } from "./role-names"
import {
  changeText,
  CODE_CHARACTERS,
  pesewasText,
  readCode,
  shownCode,
  voucherAmount,
  voucherState,
} from "./vouchers"

describe("the amount", () => {
  it.each([
    [10, 150_000, "GHS 1,500"],
    [24, 360_000, "GHS 3,600"],
    [500, 7_500_000, "GHS 75,000"],
  ])("of %i teams is %i pesewas, %s", (teams, pesewas, text) => {
    expect(voucherAmount(teams)).toBe(pesewas)
    expect(pesewasText(pesewas)).toBe(text)
  })

  it.each([9, 501, 0, -10, 10.5, NaN])("is refused for %d teams", (teams) => {
    expect(voucherAmount(teams)).toBeUndefined()
  })
})

describe("the state", () => {
  const today = "2027-08-31"
  const stoppedAt = new Date("2027-01-12T09:00:00Z")

  it.each([
    ["stopped, before anything else", stoppedAt, "2027-08-30", "stopped", 10],
    [
      "stopped, though its last day is ahead",
      stoppedAt,
      "2028-01-01",
      "stopped",
    ],
    ["expired when its last day was yesterday", null, "2027-08-30", "expired"],
    ["expired, though it is used up", null, "2027-08-30", "expired", 10],
    ["used up when no place is left", null, "2027-08-31", "used_up", 10],
    ["active with one place left", null, "2027-08-31", "active", 9],
    ["active on its last day", null, "2027-08-31", "active"],
    ["active before it", null, "2027-09-01", "active"],
  ])("is %s", (_, stopped, lastDay, state, used = 0) => {
    expect(
      voucherState({ stoppedAt: stopped, lastDay, teams: 10, used }, today)
    ).toBe(state)
  })
})

describe("the code", () => {
  it("is 12 characters that are never read as each other, and new each time", () => {
    const codes = Array.from({ length: 500 }, makeCode)

    expect(CODE_CHARACTERS).toHaveLength(31)
    expect(CODE_CHARACTERS).not.toMatch(/[01ILO]/)

    for (const code of codes) {
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]{12}$/)
    }

    expect(new Set(codes).size).toBe(500)
    // Each of the 31 is drawn, the last one too.
    expect(new Set(codes.join("")).size).toBe(31)
  })

  it("is shown in groups of four", () => {
    expect(shownCode("K7QW4MZT9RXA")).toBe("K7QW-4MZT-9RXA")
  })

  it.each([
    "k7qw 4mzt9rxa",
    "K7QW-4MZT-9RXA",
    "K7QW4MZT9RXA",
    "  k7qw–4mzt—9rxa\n",
  ])("is read the same from %j", (typed) => {
    expect(readCode(typed)).toBe("K7QW4MZT9RXA")
  })
})

describe("a line of history", () => {
  const nothing = {
    oldLastDay: null,
    newLastDay: null,
    reason: null,
    requestId: null,
  }

  it("says what was done", () => {
    expect(changeText({ ...nothing, action: "created" })).toBe("Created")
    expect(
      changeText({
        ...nothing,
        action: "last_day_changed",
        oldLastDay: "2027-08-31",
        newLastDay: "2027-12-31",
      })
    ).toBe("Last day changed from 31 Aug 2027 to 31 Dec 2027")
    expect(
      changeText({
        ...nothing,
        action: "stopped",
        reason: "the department asked for it",
      })
    ).toBe("Stopped: the department asked for it")

    const use = { ...nothing, requestId: "IGA-2026-450" }

    expect(changeText({ ...use, action: "used" })).toBe("Used for IGA-2026-450")
    expect(
      changeText({ ...use, action: "taken_back", reason: "wrong team" })
    ).toBe("Taken back from IGA-2026-450: wrong team")
  })
})

describe("the menu", () => {
  const finance = [{ href: "/finance/vouchers", label: "Vouchers" }]

  const person = {
    home: "/projects",
    workspaces: [],
    supervisorLinks: [],
    isOnProject: false,
    inbox: 0,
    invitations: 0,
    reviews: { supervises: false, waiting: 0 },
  }

  it("has only Finance for somebody who is only finance staff", () => {
    const links = appLinks({ ...person, financeLinks: finance })

    expect(links.finance).toEqual(finance)
    expect(links.work).toEqual([])
    expect(links.supervisors).toEqual([])
  })

  it("has Your projects too once they are on one, and no Finance for others", () => {
    expect(
      appLinks({ ...person, financeLinks: finance, isOnProject: true }).work
    ).toHaveLength(1)
    expect(appLinks(person).finance).toEqual([])
  })
})

it("offers Finance on no project", () => {
  expect(teamRoles).not.toContain("Finance")
})
