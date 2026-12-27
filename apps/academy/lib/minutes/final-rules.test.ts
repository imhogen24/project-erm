import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { whyNotReady } from "./approval"
import { missingAnswers } from "./complete"
import { formOf } from "./forms"
import { itemTotals } from "./items"

type Item = Parameters<typeof itemTotals>[0][number]

const task = (priority: Item["priority"], status: Item["status"]): Item => ({
  kind: "task",
  priority,
  status,
})

const parked: Item = { kind: "parked", priority: null, status: "Open" }

const decision: Item = { kind: "decision", priority: null, status: null }

const medium = task("Medium", "In progress")

const done = task("High", "Resolved")

describe("the totals", () => {
  it.each([
    [
      "the sheet",
      [done, done, done, medium, parked, decision],
      [6, 4, "66.7%", 0, 1],
    ],
    [
      "one high task in progress",
      [done, done, task("High", "In progress"), medium, parked, decision],
      [6, 3, "50.0%", 1, 1],
    ],
    ["none", [], [0, 0, "0.0%", 0, 0]],
  ] as const)("%s", (_name, items, expected) => {
    const { total, resolved, rate, openHigh, openParked } = itemTotals(items)

    expect([total, resolved, rate, openHigh, openParked]).toEqual(expected)
  })
})

describe("what stops an approval", () => {
  const tasks = (...rows: [string, string][]): JsonObject => ({
    tasks: rows.map(([priority, status], index) => ({
      id: `ACT-0${index + 1}`,
      action: "Check",
      priority,
      status,
    })),
  })

  const questions = (...signOffs: string[]): JsonObject => ({
    questions: signOffs.map((signOff, index) => ({
      id: `DEF-0${index + 1}`,
      question: "Why?",
      signOff,
    })),
  })

  it.each([
    ["nothing open, all approved", questions("Approved"), undefined],
    [
      "one high task",
      { ...questions("Approved"), ...tasks(["High", "Open"]) },
      "ACT-01 has high priority and is still open.",
    ],
    [
      "one pending",
      questions("Approved", "Approved", "Pending"),
      "Answer DEF-03 first.",
    ],
    [
      "a revision, none pending",
      questions("Approved", "Revision Req"),
      undefined,
    ],
    ["one medium task", tasks(["Medium", "Open"]), undefined],
    [
      "eight high tasks",
      tasks(
        ...Array.from({ length: 8 }, (): [string, string] => [
          "High",
          "In progress",
        ])
      ),
      "ACT-01, ACT-02, ACT-03, ACT-04, ACT-05 and 3 more have high priority and are still open.",
    ],
  ])("%s", (_name, values, message) => {
    expect(whyNotReady(values)?.message).toBe(message)
  })
})

describe("what is missing", () => {
  const review = formOf("MIN_TECH_REVIEW")

  const messages = (values: JsonObject) =>
    missingAnswers(review, values).map(
      ({ field, row, column, message }) =>
        `${[field, row, column].filter((part) => part !== undefined).join(".")}: ${message}`
    )

  it("is every answer of the meeting and a row of the form's table", () => {
    expect(messages({})).toEqual([
      ...[
        "title",
        "date",
        "start",
        "end",
        "zone",
        "facilitator",
        "noteTaker",
      ].map((field) => `${field}: Required`),
      "items: Add at least one row.",
    ])
  })

  it("is in the cell of each row somebody typed in, and in no other", () => {
    const found = messages({
      attendance: [{ name: "Nana Adjei", role: "Guest" }],
      items: [{ item: "Mesh", minutes: 15 }, {}],
      tasks: [{ status: "Open" }, { action: "Check", status: "Open" }],
    })

    expect(found).toContain("attendance.0.attendance: Say whether they came.")
    expect(found).toContain("items.0.evidence: Required")
    expect(found.filter((line) => line.startsWith("items.1"))).toEqual([])
    expect(found.filter((line) => line.startsWith("tasks."))).toEqual([
      "tasks.1.assignee: Required",
      "tasks.1.dueDate: Required",
      "tasks.1.priority: Required",
    ])
  })

  it("is never a sign-off", () => {
    const found = missingAnswers(formOf("MIN_SUPERVISOR_DEFENSE"), {
      questions: [{ question: "Why?" }],
    })

    expect(found.some(({ column }) => column === "revision")).toBe(true)
    expect(found.some(({ column }) => column === "signOff")).toBe(false)
  })
})
