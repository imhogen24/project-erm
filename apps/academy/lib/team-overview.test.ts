import { describe, expect, it } from "vitest"

import {
  matchesTeamSearch,
  matchesTeamShow,
  nextDateOf,
  orderTeams,
  orderWaitingEntries,
  supervisorForWhom,
  teamCountsOf,
  teamCountsText,
  teamsAddress,
  teamsPath,
  teamsQuery,
} from "@/lib/team-overview"
import { tilePhaseOf } from "@/lib/tile-phase"

const TODAY = "2027-03-10"

const dates = (entries: [number, string][]) => new Map(entries)

describe("nextDateOf (with today as 10 March 2027)", () => {
  it("marks one late phase when P1 is approved and P2 target passed", () => {
    expect(
      nextDateOf({
        isUnderWay: true,
        track: "AC-PD",
        storedApproved: ["02A"],
        approvals: [],
        agreedDates: dates([
          [2, "2027-03-05"],
          [3, "2027-03-26"],
        ]),
        today: TODAY,
      })
    ).toEqual({
      date: "2027-03-05",
      phase: 2,
      isLate: true,
      lateCount: 1,
    })
  })

  it("counts every late phase on the road, including ones not opened yet", () => {
    expect(
      nextDateOf({
        isUnderWay: true,
        track: "AC-PD",
        storedApproved: ["02A"],
        approvals: [],
        agreedDates: dates([
          [2, "2027-02-12"],
          [3, "2027-03-05"],
          [4, "2027-03-26"],
        ]),
        today: TODAY,
      })
    ).toEqual({
      date: "2027-02-12",
      phase: 2,
      isLate: true,
      lateCount: 2,
    })
  })

  it("treats a phase in review whose target date passed as late", () => {
    expect(
      nextDateOf({
        isUnderWay: true,
        track: "AC-PD",
        storedApproved: ["02A"],
        approvals: [],
        agreedDates: dates([[2, "2027-03-05"]]),
        today: TODAY,
      })
    ).toEqual({
      date: "2027-03-05",
      phase: 2,
      isLate: true,
      lateCount: 1,
    })
  })

  it("does not treat the target day itself as late", () => {
    expect(
      nextDateOf({
        isUnderWay: true,
        track: "AC-PD",
        storedApproved: ["02A"],
        approvals: [],
        agreedDates: dates([[2, "2027-03-10"]]),
        today: TODAY,
      })
    ).toEqual({
      date: "2027-03-10",
      phase: 2,
      isLate: false,
      lateCount: 0,
    })
  })

  it("treats a phase with an approval in force that is open for a change as done", () => {
    expect(
      nextDateOf({
        isUnderWay: true,
        track: "AC-PD",
        storedApproved: [],
        approvals: [{ workbook: "02A", result: null, isThesisOnly: false }],
        agreedDates: dates([
          [1, "2027-01-29"],
          [2, "2027-03-26"],
        ]),
        today: TODAY,
      })
    ).toEqual({
      date: "2027-03-26",
      phase: 2,
      isLate: false,
      lateCount: 0,
    })
  })

  it("skips phases off the road after a thesis-only pass", () => {
    expect(
      nextDateOf({
        isUnderWay: true,
        track: "AC-RD",
        storedApproved: ["04A", "04B", "04C", "04D", "04E"],
        approvals: [
          { workbook: "04E", result: "not_feasible", isThesisOnly: true },
        ],
        agreedDates: dates([
          [6, "2027-03-05"],
          [8, "2027-04-30"],
        ]),
        today: TODAY,
      })
    ).toEqual({
      date: "2027-04-30",
      phase: 8,
      isLate: false,
      lateCount: 0,
    })
  })

  it("returns undefined with no agreed calendar", () => {
    expect(
      nextDateOf({
        isUnderWay: true,
        track: "AC-PD",
        storedApproved: [],
        approvals: [],
        agreedDates: undefined,
        today: TODAY,
      })
    ).toBeUndefined()
  })

  it("returns undefined when finished or closed", () => {
    expect(
      nextDateOf({
        isUnderWay: false,
        track: "AC-PD",
        storedApproved: ["02A"],
        approvals: [],
        agreedDates: dates([[2, "2027-02-12"]]),
        today: TODAY,
      })
    ).toBeUndefined()
  })
})

describe("orderTeams", () => {
  const rows = [
    {
      title: "Zeta Dryer",
      code: "IGA-2026-002",
      nextDate: { date: "2027-03-25", isLate: false },
    },
    {
      title: "Alpha Dryer",
      code: "IGA-2026-005",
      nextDate: { date: "2027-03-25", isLate: false },
    },
    {
      title: "Waiting Later",
      code: "IGA-2026-004",
      nextDate: { date: "2027-03-25", isLate: false },
      oldestWaitMs: Date.parse("2027-03-09T09:00:00Z"),
    },
    {
      title: "Waiting Earlier",
      code: "IGA-2026-003",
      nextDate: { date: "2027-03-25", isLate: false },
      oldestWaitMs: Date.parse("2027-03-05T09:00:00Z"),
    },
    {
      title: "Late Second",
      code: "IGA-2026-007",
      nextDate: { date: "2027-03-05", isLate: true },
    },
    {
      title: "Late First",
      code: "IGA-2026-006",
      nextDate: { date: "2027-02-12", isLate: true },
    },
    {
      title: "Late First",
      code: "IGA-2026-001",
      nextDate: { date: "2027-02-12", isLate: true },
    },
  ]

  it("puts late earliest first, then waiting longest first, then others by title and code", () => {
    expect(
      orderTeams(rows, "under_way").map(({ title, code }) => `${title} (${code})`)
    ).toEqual([
      "Late First (IGA-2026-001)",
      "Late First (IGA-2026-006)",
      "Late Second (IGA-2026-007)",
      "Waiting Earlier (IGA-2026-003)",
      "Waiting Later (IGA-2026-004)",
      "Alpha Dryer (IGA-2026-005)",
      "Zeta Dryer (IGA-2026-002)",
    ])
  })

  it("orders finished and closed teams by title then code", () => {
    const ended = [
      { title: "Roaster", code: "IGA-2026-020" },
      { title: "Grater", code: "IGA-2026-030" },
      { title: "Roaster", code: "IGA-2026-010" },
    ]

    expect(
      orderTeams(ended, "ended").map(({ title, code }) => `${title} (${code})`)
    ).toEqual([
      "Grater (IGA-2026-030)",
      "Roaster (IGA-2026-010)",
      "Roaster (IGA-2026-020)",
    ])
  })

  it("orders waiting entries within a team longest wait first", () => {
    expect(
      orderWaitingEntries([
        { what: "Calendar", since: new Date("2027-03-09T10:00:00Z") },
        { what: "P1 Brief", since: new Date("2027-03-05T10:00:00Z") },
      ]).map(({ what }) => what)
    ).toEqual(["P1 Brief", "Calendar"])
  })
})

describe("counts", () => {
  it("counts under-way teams, late teams, and waiting teams even when a team is both", () => {
    const counts = teamCountsOf([
      {
        state: "ready",
        nextDate: { isLate: true },
        waiting: [{ what: "P2" }],
      },
      { state: "ready", nextDate: { isLate: true }, waiting: [] },
      {
        state: "setting_up",
        nextDate: undefined,
        waiting: [{ what: "Calendar" }],
      },
      { state: "ready", nextDate: { isLate: false }, waiting: [] },
      { state: "ready", nextDate: { isLate: false }, waiting: [] },
      // Ended projects never count.
      {
        state: "closed",
        nextDate: { isLate: true },
        waiting: [{ what: "P1" }],
      },
      { state: "completed", nextDate: undefined, waiting: [] },
    ])

    expect(counts).toEqual({ total: 5, late: 2, waiting: 2 })
    expect(teamCountsText(counts)).toBe("5 teams, 2 late, 2 waiting for approval")
  })

  it("uses singular for 1 team and omits zero parts", () => {
    expect(teamCountsText({ total: 0, late: 0, waiting: 0 })).toBe("0 teams")
    expect(teamCountsText({ total: 1, late: 0, waiting: 0 })).toBe("1 team")
    expect(teamCountsText({ total: 1, late: 1, waiting: 0 })).toBe(
      "1 team, 1 late"
    )
    expect(teamCountsText({ total: 1, late: 0, waiting: 1 })).toBe(
      "1 team, 1 waiting for approval"
    )
    expect(teamCountsText({ total: 3, late: 1, waiting: 2 })).toBe(
      "3 teams, 1 late, 2 waiting for approval"
    )
  })
})

describe("address, search and show filters", () => {
  it("reads the query parameters and defaults unknown show values to under_way", () => {
    expect(teamsQuery({})).toEqual({ search: "", show: "under_way" })
    expect(teamsQuery({ q: "  kojo  ", show: "late" })).toEqual({
      search: "kojo",
      show: "late",
    })
    expect(teamsQuery({ show: "waiting" })).toEqual({
      search: "",
      show: "waiting",
    })
    expect(teamsQuery({ show: "ended" })).toEqual({
      search: "",
      show: "ended",
    })
    expect(teamsQuery({ show: "bogus" })).toEqual({
      search: "",
      show: "under_way",
    })
    expect(teamsQuery({ q: ["first", "second"], show: ["ended", "late"] })).toEqual({
      search: "first",
      show: "ended",
    })
  })

  it("omits empty search and default show from the address", () => {
    expect(teamsPath("ws-1")).toBe("/w/ws-1/teams")
    expect(teamsAddress("ws-1", { search: "", show: "under_way" })).toBe(
      "/w/ws-1/teams"
    )
    expect(teamsAddress("ws-1", { search: "  kojo ", show: "under_way" })).toBe(
      "/w/ws-1/teams?q=kojo"
    )
    expect(teamsAddress("ws-1", { search: "", show: "late" })).toBe(
      "/w/ws-1/teams?show=late"
    )
    expect(teamsAddress("ws-1", { search: "efua", show: "ended" })).toBe(
      "/w/ws-1/teams?q=efua&show=ended"
    )
  })

  it("matches when every typed word is in title, code, leader or supervisor ignoring case", () => {
    const team = {
      title: "Cassava Grater with Safety Interlock",
      code: "IGA-2026-469",
      leader: "Efua Asante",
      supervisor: "Dr. K. Mensah-Bonsu",
    }

    expect(matchesTeamSearch(team, "")).toBe(true)
    expect(matchesTeamSearch(team, "grater EFUA")).toBe(true)
    expect(matchesTeamSearch(team, "469 mensah")).toBe(true)
    expect(matchesTeamSearch(team, "grater kojo")).toBe(false)
    expect(
      matchesTeamSearch({ ...team, supervisor: undefined }, "mensah")
    ).toBe(false)
  })

  it("filters by show choice, keeping late and waiting to teams under way", () => {
    const lateTeam = {
      state: "ready" as const,
      nextDate: { date: "2027-03-01", phase: 1, isLate: true, lateCount: 1 },
      waiting: [],
    }

    const waitingTeam = {
      state: "setting_up" as const,
      waiting: [
        {
          key: "cal",
          what: "Calendar",
          waited: "1 working day",
          forWhom: "supervisor",
        },
      ],
    }

    const closedTeam = {
      state: "closed" as const,
      waiting: [],
    }

    expect(matchesTeamShow(lateTeam, "under_way")).toBe(true)
    expect(matchesTeamShow(lateTeam, "late")).toBe(true)
    expect(matchesTeamShow(lateTeam, "waiting")).toBe(false)
    expect(matchesTeamShow(lateTeam, "ended")).toBe(false)

    expect(matchesTeamShow(waitingTeam, "waiting")).toBe(true)
    expect(matchesTeamShow(waitingTeam, "late")).toBe(false)

    expect(matchesTeamShow(closedTeam, "under_way")).toBe(false)
    expect(matchesTeamShow(closedTeam, "late")).toBe(false)
    expect(matchesTeamShow(closedTeam, "waiting")).toBe(false)
    expect(matchesTeamShow(closedTeam, "ended")).toBe(true)
  })

  it("names who confirms a waiting supervisor request", () => {
    expect(supervisorForWhom("contact", "university_course")).toBe(
      "department contact"
    )
    expect(supervisorForWhom("contact", "student_association")).toBe(
      "association contact"
    )
    expect(supervisorForWhom("imhogen", "independent")).toBe("IMHOGEN")
    expect(supervisorForWhom("imhogen", "university_course")).toBe("IMHOGEN")
  })
})

describe("tilePhaseOf", () => {
  it("picks the last opened phase on the project's route", () => {
    expect(
      tilePhaseOf({ id: "p1", serviceTrack: "AC-PD" }, [
        { projectId: "p1", workbook: "02A", state: "approved" },
        { projectId: "p2", workbook: "02B", state: "in_review" },
        { projectId: "p1", workbook: "02B", state: "in_review" },
      ])
    ).toEqual({ number: 2, state: "in_review" })
  })
})
