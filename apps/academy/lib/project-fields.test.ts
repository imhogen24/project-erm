import { describe, expect, it } from "vitest"
import { z } from "zod"

import { serviceTracks } from "@/db/schema"

import {
  emptyProjectForm,
  isOutputOpen,
  isResearchFirstOpen,
  outputChoices,
  researchFirstChoices,
  projectFields,
  type ProjectForm,
  type ProjectRules,
} from "./project-fields"

const TODAY = "2026-12-10"

const complete: ProjectForm = {
  title: "Automated Cassava Peeler & Grater Prototype",
  problemStatement:
    "Design and test a safe, high-throughput cassava peeling and grating machine for small-scale processors.",
  academicLevel: "final_year_capstone",
  defenceDate: "2027-04-15",
  durationWeeks: "16",
  output: "machine",
  researchFirst: "no",
  teamKind: "university_course",
  group: "Mechanical, KNUST",
}

function check(form: ProjectForm, rules: Partial<ProjectRules> = {}) {
  const parsed = projectFields({ today: TODAY, ...rules }).safeParse(form)

  return parsed.success ? parsed.data : z.flattenError(parsed.error).fieldErrors
}

const wrong = (change: Partial<ProjectForm>, rules?: Partial<ProjectRules>) =>
  check({ ...complete, ...change }, rules)

describe("the project form", () => {
  it("takes the sheet's answers", () => {
    expect(check(complete)).toEqual({
      ...complete,
      durationWeeks: 16,
      researchFirst: false,
    })
  })

  it("names every missing answer of an empty form", () => {
    expect(check(emptyProjectForm)).toEqual({
      title: ["Give the project a title."],
      problemStatement: ["Describe the problem in at least 30 characters."],
      academicLevel: ["Choose the academic level."],
      defenceDate: ["Pick a date after today."],
      durationWeeks: ["Enter 8 to 32 weeks."],
      output: ["Choose what your project makes."],
      researchFirst: ["Choose Yes or No."],
      teamKind: ["Choose the kind of team."],
    })
  })

  it.each<[Partial<ProjectForm>, Record<string, string[]>]>([
    [{ title: "a".repeat(151) }, { title: ["Use at most 150 characters."] }],
    [
      { problemStatement: `  ${"a".repeat(29)}  ` },
      { problemStatement: ["Describe the problem in at least 30 characters."] },
    ],
    [
      { problemStatement: "a".repeat(2001) },
      { problemStatement: ["Use at most 2000 characters."] },
    ],
    [{ defenceDate: TODAY }, { defenceDate: ["Pick a date after today."] }],
    [{ defenceDate: "soon" }, { defenceDate: ["Pick a date after today."] }],
    [{ durationWeeks: "7" }, { durationWeeks: ["Enter 8 to 32 weeks."] }],
    [{ durationWeeks: "33" }, { durationWeeks: ["Enter 8 to 32 weeks."] }],
    [{ durationWeeks: "8.5" }, { durationWeeks: ["Enter 8 to 32 weeks."] }],
    [
      { group: " " },
      { group: ["Choose the department or association of this team."] },
    ],
    [
      { teamKind: "student_association", group: "" },
      { group: ["Choose the department or association of this team."] },
    ],
  ])("refuses %o", (change, errors) => {
    expect(wrong(change)).toEqual(errors)
  })

  it.each([
    { title: "a".repeat(150) },
    { problemStatement: "a".repeat(30) },
    { defenceDate: "2026-12-11" },
    { durationWeeks: "8" },
    { durationWeeks: "32" },
  ])("takes the edge %o", (change) => {
    expect(wrong(change)).toHaveProperty("output", "machine")
  })

  it("asks an independent team for no department, and research not whether it comes first", () => {
    expect(wrong({ teamKind: "independent", group: "" })).toMatchObject({
      group: null,
    })
    expect(
      wrong({ output: "research", researchFirst: "" }, { open: serviceTracks })
    ).toMatchObject({ output: "research", researchFirst: null })
  })

  it("refuses a route that is not open, unless it is the project's own", () => {
    const closed = "Choose one of the routes shown."
    const withoutNewLine = { open: ["AC-PD", "AC-PR-A", "AC-RD"] as const }

    expect(wrong({ output: "new_line" }, withoutNewLine)).toEqual({
      output: [closed],
    })
    expect(wrong({ researchFirst: "yes" }, { open: ["AC-PD"] })).toEqual({
      researchFirst: [closed],
    })

    // Every route is open now.
    for (const form of [
      { output: "research", researchFirst: "" },
      { researchFirst: "yes" },
      { output: "new_line", researchFirst: "yes" },
      { output: "new_line", researchFirst: "no" },
    ]) {
      expect(wrong(form), JSON.stringify(form)).toMatchObject({
        output: form.output ?? "machine",
      })
    }

    expect(wrong({ output: "existing_process" })).toMatchObject({
      output: "existing_process",
    })
    expect(
      wrong(
        { output: "new_line" },
        {
          ...withoutNewLine,
          saved: { track: "AC-PR-B", defenceDate: "2027-04-15" },
        }
      )
    ).toMatchObject({ output: "new_line" })
  })

  it("keeps a defence date that has passed, and wants a new one after the start date", () => {
    const saved = {
      track: "AC-PD",
      defenceDate: "2026-11-01",
      calendarStart: "2027-01-04",
    } as const

    expect(
      wrong(
        { defenceDate: "2026-11-01" },
        { saved: { ...saved, calendarStart: undefined } }
      )
    ).toMatchObject({ defenceDate: "2026-11-01" })
    expect(wrong({ defenceDate: "2027-01-04" }, { saved })).toEqual({
      defenceDate: ["The defence must be after the start date, 4 Jan 2027."],
    })
    expect(wrong({ defenceDate: "2027-01-05" }, { saved })).toMatchObject({
      defenceDate: "2027-01-05",
    })
  })
})

describe("the answers that can be picked", () => {
  const outputs = [
    "machine",
    "existing_process",
    "new_line",
    "research",
  ] as const

  it("are only the open routes and No while research is closed", () => {
    const open = { open: ["AC-PD", "AC-PR-A"] as const }

    expect(outputs.map((each) => isOutputOpen(each, open))).toEqual([
      true,
      true,
      false,
      false,
    ])
    expect(isResearchFirstOpen("yes", "machine", open)).toBe(false)
    expect(isResearchFirstOpen("no", "machine", open)).toBe(true)
  })

  it("are the only ones the form offers", () => {
    const valuesOf = (choices: { value: string }[]) =>
      choices.map(({ value }) => value)

    const open = { open: ["AC-PD", "AC-PR-A"] as const }

    expect(valuesOf(outputChoices({}))).toHaveLength(outputs.length)
    expect(valuesOf(outputChoices(open)).toSorted()).toEqual([
      "existing_process",
      "machine",
    ])
    expect(researchFirstChoices("machine", open)).toEqual([
      { value: "no", label: "No" },
    ])

    // The project's own stays.
    expect(
      valuesOf(
        outputChoices({
          ...open,
          saved: { track: "AC-PR-B", defenceDate: "2027-06-30" },
        })
      )
    ).toContain("new_line")
  })

  it("are all of them now that every route is open", () => {
    expect(outputs.every((each) => isOutputOpen(each, {}))).toBe(true)

    for (const output of outputs) {
      expect(isResearchFirstOpen("yes", output, {})).toBe(true)
    }

    expect(isResearchFirstOpen("no", "machine", {})).toBe(true)
    expect(isResearchFirstOpen("no", "new_line", {})).toBe(true)
    expect(
      isResearchFirstOpen("no", "new_line", {
        open: ["AC-PD", "AC-PR-A", "AC-RD"],
      })
    ).toBe(false)
  })

  it("are all once every route is open", () => {
    const open = { open: serviceTracks }

    expect(outputs.every((each) => isOutputOpen(each, open))).toBe(true)
    expect(isResearchFirstOpen("yes", undefined, open)).toBe(true)
  })

  it("include the project's own closed route", () => {
    const picks = {
      open: ["AC-PD", "AC-PR-A"],
      saved: { track: "AC-PR-B", defenceDate: "2027-06-30" },
    } as const

    expect(outputs.map((each) => isOutputOpen(each, picks))).toEqual([
      true,
      true,
      true,
      false,
    ])
  })
})
