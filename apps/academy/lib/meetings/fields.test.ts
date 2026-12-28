import { describe, expect, it } from "vitest"

import {
  meetingFields,
  meetingFormOptions,
  meetingMessages,
  peopleProblem,
  tickedPeople,
  type MeetingValues,
} from "./fields"

const now = new Date("2026-12-10T08:00:00Z")

const answers: MeetingValues = {
  title: " P4 Simulation V&V & AG-4 Gate Prep ",
  belongsTo: "02D",
  form: "MIN_TECH_REVIEW",
  date: "2026-12-18",
  start: "10:00",
  end: "11:00",
  timeZone: "Africa/Accra",
  where: "online",
  link: "https://meet.example/p4-review",
  place: "Mechanical lab 2",
  agenda: "",
  people: ["a", "b"],
}

function wrong(change: Partial<MeetingValues>) {
  const { error } = meetingFields(() => now).safeParse({
    ...answers,
    ...change,
  })

  return Object.fromEntries(
    (error?.issues ?? []).map(({ path, message }) => [path[0], message])
  )
}

describe("the answers of the dialog", () => {
  it("keep only the link or the place, whichever fits", () => {
    expect(meetingFields(() => now).parse(answers)).toMatchObject({
      title: "P4 Simulation V&V & AG-4 Gate Prep",
      workbook: "02D",
      link: "https://meet.example/p4-review",
      place: null,
    })
    expect(
      meetingFields(() => now).parse({
        ...answers,
        belongsTo: "setup",
        where: "in_person",
      })
    ).toMatchObject({ workbook: null, link: null, place: "Mechanical lab 2" })
  })

  it.each<[Partial<MeetingValues>, Record<string, string>]>([
    [{ title: " " }, { title: meetingMessages.title }],
    [{ title: "a".repeat(201) }, { title: meetingMessages.titleLength }],
    [{ belongsTo: "" }, { belongsTo: meetingMessages.belongsTo }],
    [{ form: "MIN_BLANK_PAD" }, { form: meetingMessages.form }],
    [{ date: "2026-02-31" }, { date: meetingMessages.date }],
    [{ start: "" }, { start: meetingMessages.start }],
    [{ end: "" }, { end: meetingMessages.end }],
    [{ end: "10:00" }, { end: "The end must be after the start." }],
    [{ end: "09:00" }, { end: "The end must be after the start." }],
    [
      { date: "2026-12-10", start: "08:00", end: "09:00" },
      { start: "The start has passed. Pick a later time." },
    ],
    [{ timeZone: "Mars/Base" }, { timeZone: meetingMessages.timeZone }],
    [
      { link: "http://meet.example/a" },
      { link: "Enter a link that starts with https://" },
    ],
    [
      { link: "https://meet.example/a\nX-EVIL:1" },
      { link: "Enter a link that starts with https://" },
    ],
    [{ where: "in_person", place: "" }, { place: meetingMessages.place }],
    [{ agenda: "a".repeat(2001) }, { agenda: meetingMessages.agendaLength }],
  ])("refuse %j", (change, problems) => {
    expect(wrong(change)).toEqual(problems)
  })

  it("say everything that is wrong at once", () => {
    expect(
      Object.keys(wrong({ title: "", date: "", start: "", end: "", link: "" }))
    ).toEqual(["title", "date", "start", "end", "link"])
  })
})

it("offers the five kinds word for word, and no blank page", () => {
  expect(meetingFormOptions.map(({ label }) => label)).toEqual([
    "Stakeholder & Problem Discovery",
    "Sprint Cycle & Team Kick-Off",
    "Weekly Design Huddle & Lab Sync",
    "Technical & Stage-Gate Review",
    "Lecturer Critique & Defense",
  ])
})

const person = (id: string, isStudent: boolean) => ({
  id,
  name: id,
  role: "",
  isStudent,
})

const invitable = [
  person("lead", true),
  person("second", true),
  person("supervisor", false),
  person("mentor", false),
]

describe("the people", () => {
  it.each([
    ["MIN_TEAM_SYNC", ["lead", "second"], undefined],
    ["MIN_TEAM_SYNC", ["lead"], "Pick at least two people."],
    ["MIN_TEAM_SYNC", ["lead", "lead"], "Pick at least two people."],
    ["MIN_TEAM_SYNC", ["supervisor", "mentor"], "Pick at least one student."],
    [
      "MIN_KICKOFF",
      ["lead", "supervisor"],
      "A kick-off needs every student. Change the people.",
    ],
    ["MIN_KICKOFF", ["lead", "second"], undefined],
    [
      "MIN_TEAM_SYNC",
      ["lead", "second", "gone"],
      "Someone here is no longer on the project. Change the people.",
    ],
  ])("of %s with %j: %s", (form, people, problem) => {
    expect(peopleProblem({ form, people }, invitable)).toBe(problem)
  })

  it("always have the planner, and every student of a kick-off", () => {
    const at = { plannerId: "supervisor", people: ["mentor", "gone"] }

    expect(tickedPeople({ ...at, form: "MIN_TEAM_SYNC" }, invitable)).toEqual([
      "supervisor",
      "mentor",
    ])
    expect(tickedPeople({ ...at, form: "MIN_KICKOFF" }, invitable)).toEqual([
      "lead",
      "second",
      "supervisor",
      "mentor",
    ])
  })

  it("no longer have a planner who left", () => {
    expect(
      tickedPeople(
        { plannerId: "gone", people: ["gone", "lead"], form: "MIN_TEAM_SYNC" },
        invitable
      )
    ).toEqual(["lead"])
  })
})
