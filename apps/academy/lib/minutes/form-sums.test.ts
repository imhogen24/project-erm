import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import type { MinutesFormCode } from "@/db/minutes-lists"

import { minutesSums } from "./form-sums"
import { formOf } from "./forms"

const sums = (code: MinutesFormCode, values: JsonObject) =>
  minutesSums(formOf(code), values)

const present = (count: number, rows: number) =>
  Array.from({ length: rows }, (_, index) => ({
    name: `Person ${index}`,
    attendance: index < count ? "Present" : "Excused",
  }))

const rows = (column: string, answers: string[], more: JsonObject = {}) =>
  answers.map((answer) => ({ ...more, [column]: answer }))

const repeat = (answer: string, count: number) =>
  Array.from({ length: count }, () => answer)

const topics = (count: number) =>
  rows("topic", repeat("Hygiene", count), { minutes: 15 })

describe("the attendance", () => {
  it.each([
    [6, 6, "6 of 6 present", "100.0%", "Everyone present"],
    [5, 6, "5 of 6 present", "83.3%", "Check absences"],
    [0, 0, "0 of 0 present", "0.0%", "Check absences"],
  ])("of a kick-off with %i in %i rows", (there, all, text, rate, quorum) => {
    expect(
      sums("MIN_KICKOFF", { attendance: present(there, all) })
    ).toMatchObject({ present: text, presentRate: rate, quorum })
  })

  it("of every other form needs only half", () => {
    for (const code of [
      "MIN_DISCOVERY",
      "MIN_TEAM_SYNC",
      "MIN_TECH_REVIEW",
      "MIN_SUPERVISOR_DEFENSE",
    ] as const) {
      expect(sums(code, { attendance: present(3, 6) }).quorum).toBe(
        "Quorum met"
      )
    }
  })
})

describe("a discovery", () => {
  it.each([
    [4, "4 topics", "60 min", "Complete"],
    [2, "2 topics", "30 min", "Complete"],
    [1, "1 topic", "15 min", "Add items"],
    [0, "0 topics", "0 min", "Add items"],
  ])("of %i topics", (count, text, agendaTime, agendaState) => {
    expect(
      sums("MIN_DISCOVERY", {
        discussion: [...topics(count), { id: "DSC-09" }],
      })
    ).toMatchObject({ topics: text, agendaTime, agendaState })
  })
})

describe("a kick-off", () => {
  const clear = (yes: number, no = 0) => [
    ...repeat("Yes", yes),
    ...repeat("No", no),
  ]

  it.each([
    [clear(4), 6, "4 of 4 clear", "Ready to start"],
    [clear(4), 5, "4 of 4 clear", "Unblock first"],
    [clear(3, 1), 6, "3 of 4 clear", "Unblock first"],
    [[], 6, "0 of 0 clear", "Unblock first"],
  ])("with %j and %i of 6 there", (answers, there, goalsClear, sprintState) => {
    expect(
      sums("MIN_KICKOFF", {
        attendance: present(there, 6),
        goals: [...rows("clear", answers), { id: "KCK-09" }],
      })
    ).toMatchObject({ goalsClear, sprintState })
  })
})

describe("a huddle", () => {
  it.each([
    [
      ["On Track", "On Track", "On Track", "At Risk"],
      "4 workstreams",
      "0 blocked",
      "No blockers",
    ],
    [
      ["On Track", "On Track", "Blocked"],
      "3 workstreams",
      "1 blocked",
      "Escalate blockers",
    ],
    [[], "0 workstreams", "0 blocked", ""],
  ])("with %j", (answers, workstreamCount, blocked, syncState) => {
    expect(
      sums("MIN_TEAM_SYNC", {
        workstreams: [...rows("syncStatus", answers), { id: "SYN-09" }],
      })
    ).toMatchObject({ workstreamCount, blocked, syncState })
  })
})

describe("a technical review", () => {
  it.each([
    [repeat("Pass", 4), "4 items", "60 min", "4 of 4 passed", "Review clear"],
    [
      [...repeat("Pass", 3), "Action Req"],
      "4 items",
      "60 min",
      "3 of 4 passed",
      "Review clear",
    ],
    [
      [...repeat("Pass", 3), "Blocked"],
      "4 items",
      "60 min",
      "3 of 4 passed",
      "Gate blocked",
    ],
    [[], "0 items", "0 min", "0 of 0 passed", ""],
  ])("with %j", (answers, text, agendaTime, passes, reviewState) => {
    expect(
      sums("MIN_TECH_REVIEW", {
        items: [
          ...rows("gateStatus", answers, { minutes: 15 }),
          { id: "REV-09" },
        ],
      })
    ).toMatchObject({ topics: text, agendaTime, passes, reviewState })
  })
})

describe("a defense", () => {
  const question = (signOff: string, revision = "No") => ({
    question: "Why?",
    revision,
    signOff,
  })

  const approved = question("Approved")

  it.each([
    [
      "all approved",
      [approved, approved, approved, approved],
      "4 questions",
      "0 revisions",
      "Approved",
    ],
    [
      "one pending that needs a revision",
      [approved, approved, approved, question("Pending", "Yes")],
      "4 questions",
      "1 revision",
      "Revision or pending",
    ],
    [
      "one pending",
      [approved, question("Pending")],
      "2 questions",
      "0 revisions",
      "Revision or pending",
    ],
    [
      "one approved that needs a revision",
      [question("Approved", "Yes")],
      "1 question",
      "1 revision",
      "Revision or pending",
    ],
    ["no row", [], "0 questions", "0 revisions", ""],
  ])("with %s", (_name, asked, questionCount, revisions, defenseState) => {
    expect(
      sums("MIN_SUPERVISOR_DEFENSE", {
        // An empty row starts as Pending.
        questions: [...asked, { id: "DEF-09", signOff: "Pending" }],
      })
    ).toMatchObject({ questionCount, revisions, defenseState })
  })
})
