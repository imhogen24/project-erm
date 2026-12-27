import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { minutesForms, type MinutesFormCode } from "@/db/minutes-lists"
import { routes } from "@/lib/project-routes"

import { formOf } from "./forms"
import { issues, issuesFor, nameOfIssue } from "./issues"
import { minutesProblems } from "./problems"
import { heldSignOff, savedRows, withHeldSignOffs } from "./sign-off"
import { usualForm, usualForms } from "./usual-form"

describe("the usual form", () => {
  it("is there for every phase of every route, open and in review", () => {
    for (const { phases } of Object.values(routes)) {
      for (const { workbook } of phases) {
        for (const state of ["open", "in_review"]) {
          expect(minutesForms).toContain(usualForm(workbook, { state }))
        }
      }
    }
  })

  it.each<[string, MinutesFormCode, MinutesFormCode]>([
    ["02A", "MIN_DISCOVERY", "MIN_TECH_REVIEW"],
    ["03A", "MIN_DISCOVERY", "MIN_TECH_REVIEW"],
    ["04A", "MIN_DISCOVERY", "MIN_TECH_REVIEW"],
    ["02G", "MIN_TECH_REVIEW", "MIN_SUPERVISOR_DEFENSE"],
    ["03H", "MIN_TECH_REVIEW", "MIN_SUPERVISOR_DEFENSE"],
    ["04H", "MIN_TECH_REVIEW", "MIN_SUPERVISOR_DEFENSE"],
  ])("of %s", (workbook, open, inReview) => {
    expect(Object.entries(usualForms)).toContainEqual([
      workbook,
      { open, inReview },
    ])
  })

  it("of every other phase is the huddle, then the technical review", () => {
    const others = Object.entries(usualForms).filter(
      ([workbook]) => !/^0(2[AG]|[34][AH])$/.test(workbook)
    )

    expect(others).toHaveLength(17)

    for (const [, usual] of others) {
      expect(usual).toEqual({
        open: "MIN_TEAM_SYNC",
        inReview: "MIN_TECH_REVIEW",
      })
    }
  })

  it("of a last phase is the one of the last phase of its route", () => {
    for (const { phases } of Object.values(routes)) {
      expect(usualForm(phases.at(-1)!.workbook, { state: "in_review" })).toBe(
        "MIN_SUPERVISOR_DEFENSE"
      )
    }
  })

  it("of Project setup is a kick-off only over the calendar", () => {
    expect(usualForm(null, { page: "calendar" })).toBe("MIN_KICKOFF")
    expect(usualForm(null, { page: "team" })).toBe("MIN_DISCOVERY")
    expect(usualForm(null, {})).toBe("MIN_DISCOVERY")
    // Not of a phase.
    expect(usualForm("02B", { state: "open", page: "calendar" })).toBe(
      "MIN_TEAM_SYNC"
    )
  })
})

describe("the issues", () => {
  it.each([
    ["PD", 26],
    ["PR", 23],
    ["RD", 24],
  ])("%s are as many as in their tab", (prefix, count) => {
    const found = issues.filter(({ id }) => id.startsWith(prefix))

    expect(found).toHaveLength(count)
    expect(new Set(found.map(({ id }) => id)).size).toBe(count)
  })

  it("each belong to a phase of a route, the one their number says", () => {
    const phases = Object.values(routes).flatMap((route) => route.phases)

    for (const { id, workbook } of issues) {
      expect(
        phases.find((phase) => phase.workbook === workbook)?.number,
        id
      ).toBe(Number(id[3]))
    }
  })

  it("of a route leave out those of other phases, and start with the own ones", () => {
    const ids = issuesFor("AC-PR-A", "03F").map(({ id }) => id)

    expect(ids.slice(0, 4)).toEqual(["PR-601", "PR-602", "PR-603", "PR-101"])
    expect(ids).not.toContain("PR-301")
    expect(
      issuesFor("AC-PD", null).every(({ id }) => id.startsWith("PD"))
    ).toBe(true)
  })

  it("are named with their title", () => {
    expect(nameOfIssue("PD-201")).toBe(
      "PD-201 Model 7-Stage TrfP (Od1->Od2 & M/E/I/L)"
    )
  })
})

describe("what is wrong in a form", () => {
  const meeting = { start: "09:00", end: "10:00" }
  const topic = (name: string, minutes = 15) => ({ topic: name, minutes })

  const short = {
    field: "discussion",
    row: 0,
    column: "topic",
    message: "Enter at least 3 characters.",
  }

  it.each<[string, MinutesFormCode, JsonObject, unknown[]]>([
    ["two letters", "MIN_DISCOVERY", { discussion: [topic("ab")] }, [short]],
    [
      "two letters and spaces",
      "MIN_DISCOVERY",
      { discussion: [topic(" ab  ")] },
      [short],
    ],
    ["three letters", "MIN_DISCOVERY", { discussion: [topic("abc")] }, []],
    ["no letters yet", "MIN_DISCOVERY", { discussion: [topic("")] }, []],
    [
      "a discovery that takes too long",
      "MIN_DISCOVERY",
      { discussion: [topic("Power", 45), topic("Hygiene", 20)] },
      [
        {
          field: "discussion",
          message: "The agenda takes 65 minutes, but the meeting lasts 60.",
        },
      ],
    ],
    [
      "a review that takes too long",
      "MIN_TECH_REVIEW",
      { items: [{ item: "Mesh", minutes: 61 }] },
      [
        {
          field: "items",
          message: "The agenda takes 61 minutes, but the meeting lasts 60.",
        },
      ],
    ],
    [
      "a review with half a minute",
      "MIN_TECH_REVIEW",
      { items: [{ item: "Me", minutes: 0.5 }] },
      [
        {
          field: "items",
          row: 0,
          column: "minutes",
          message: "Enter whole minutes, 1 or more.",
        },
      ],
    ],
    ["a huddle without times", "MIN_TEAM_SYNC", {}, []],
  ])("%s", (_name, code, values, problems) => {
    expect(minutesProblems(formOf(code), { ...meeting, ...values })).toEqual(
      problems
    )
  })
})

describe("the sign-off as the form shows it to a student", () => {
  const saved: JsonObject[] = [
    { id: "DEF-01", question: "Why?", response: "So", signOff: "Approved" },
    { id: "DEF-02", question: "How?", signOff: "Revision Req" },
  ]

  it("goes back to Pending as the row is typed in, and stays in the others", () => {
    expect(
      withHeldSignOffs(saved, {
        questions: [{ ...saved[0], response: "So!" }, saved[1]!, {}],
      }).questions
    ).toMatchObject([
      { signOff: "Pending" },
      { signOff: "Revision Req" },
      { signOff: "Pending" },
    ])
  })

  it("stays Pending once that is saved, also when the old text is back", () => {
    const after = savedRows(
      saved,
      { questions: [{ id: "DEF-01", question: "Why?" }, { question: "New" }] },
      ["DEF-01", "DEF-03"]
    )

    expect(after.map(({ id }) => id)).toEqual(["DEF-01", "DEF-03"])
    expect(heldSignOff(after, saved[0]!)).toBe("Pending")
  })
})
