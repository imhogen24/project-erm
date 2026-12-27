import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { describe, expect, it } from "vitest"

import { blankPage } from "./blank-page"
import { minutesProblems } from "./problems"

const right = {
  date: "2026-11-28",
  start: "11:00",
  end: "11:30",
  recordingAgreed: false,
  notes: [
    { topic: "Bearing", minutes: 15 },
    { topic: "Bolts", minutes: 15 },
  ],
  parked: [{ topic: "Colour", targetDate: "2026-11-28" }],
  tasks: [{ action: "Revise", dueDate: "2026-11-29" }],
}

const time = "Enter whole minutes, 1 or more."

const address = "Enter a web address that starts with https://."

const agreed = "Everyone must agree before a recording is linked."

const early = "The date cannot be before the meeting."

const wrongEnd = { field: "end", message: "The end must be after the start." }

const notes = (minutes: number) => ({
  notes: [{ topic: "Bearing", minutes }],
})

describe("what is wrong at once", () => {
  it("is nothing on the sheet's own page, nor on an empty one", () => {
    expect(minutesProblems(blankPage, right)).toEqual([])
    expect(minutesProblems(blankPage, {})).toEqual([])
  })

  it.each<[string, JsonObject, FieldError[]]>([
    ["an end at the start", { end: "11:00" }, [wrongEnd]],
    ["an end before the start", { end: "10:59" }, [wrongEnd]],
    [
      "more minutes than the meeting has",
      { notes: [right.notes[0]!, { topic: "Bolts", minutes: 20 }] },
      [
        {
          field: "notes",
          message: "The agenda takes 35 minutes, but the meeting lasts 30.",
        },
      ],
    ],
    ...[0, -5, 1.5].map((minutes): [string, JsonObject, FieldError[]] => [
      `${minutes} minutes`,
      notes(minutes),
      [{ field: "notes", row: 0, column: "minutes", message: time }],
    ]),
    ...["http://meet.example", "https://", "meet.example", "https:// a b"].map(
      (recordingLink): [string, JsonObject, FieldError[]] => [
        recordingLink,
        { recordingLink, recordingAgreed: true },
        [{ field: "recordingLink", message: address }],
      ]
    ),
    [
      "a recording nobody agreed to",
      { recordingLink: "https://meet.example/a" },
      [{ field: "recordingAgreed", message: agreed }],
    ],
    [
      "a parked topic before the meeting",
      { parked: [{ topic: "Colour", targetDate: "2026-11-27" }] },
      [{ field: "parked", row: 0, column: "targetDate", message: early }],
    ],
    [
      "a task before the meeting",
      { tasks: [{}, { action: "Revise", dueDate: "2026-11-27" }] },
      [{ field: "tasks", row: 1, column: "dueDate", message: early }],
    ],
  ])("is %s", (_name, change, problems) => {
    expect(minutesProblems(blankPage, { ...right, ...change })).toEqual(
      problems
    )
  })

  it("is not a recording everyone agreed to", () => {
    expect(
      minutesProblems(blankPage, {
        ...right,
        recordingLink: "https://meet.example/a",
        recordingAgreed: true,
      })
    ).toEqual([])
  })
})
