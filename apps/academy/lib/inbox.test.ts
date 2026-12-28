import { describe, expect, it } from "vitest"

import {
  agoText,
  inOrder,
  isPassed,
  isShownIn,
  kindShows,
  readShow,
  type InboxKind,
  type InboxRow,
} from "./inbox"

const row = (id: string, since: string, due?: string): InboxRow => ({
  id,
  kind: "task",
  what: id,
  path: "/",
  project: { id: "1", name: "Peeler", code: "IGA-2026-901" },
  since: new Date(since),
  due,
})

const kinds: InboxKind[] = [
  "sent_back",
  "open_for_change",
  "mark",
  "change_request",
  "checked_mark",
  "phase",
  "thesis",
  "test_plan",
  "minutes",
  "mention",
  "task",
]

describe("the choice in the address", () => {
  it.each([
    ["tasks", true, "tasks"],
    ["tasks", false, "tasks"],
    ["review", true, "review"],
    ["review", false, "all"],
    ["wrong", true, "all"],
    [undefined, true, "all"],
    [["mentions", "tasks"], true, "mentions"],
  ])("%s is %s for a supervisor: %s", (value, supervises, show) => {
    expect(readShow(value, { supervises })).toBe(show)
  })

  it("shows every kind under All and under one other choice", () => {
    for (const kind of kinds) {
      const under = (
        ["all", "returned", "changes", "review", "mentions", "tasks"] as const
      ).filter((show) => isShownIn({ kind }, show))

      expect(under).toEqual(["all", kindShows[kind]])
    }
  })
})

describe("a due date", () => {
  it.each([
    ["2026-12-23", "2026-12-23", false],
    ["2026-12-23", "2026-12-24", true],
    [undefined, "2026-12-24", false],
  ])("%s on %s has passed: %s", (due, today, passed) => {
    expect(isPassed({ due }, today)).toBe(passed)
  })
})

it.each([
  ["2026-12-24T08:00:00Z", "1 hour ago"],
  ["2026-12-18T08:00:00Z", "6 days ago"],
  ["2026-12-17T08:00:00Z", "7 days ago"],
  ["2026-11-24T08:00:00Z", "30 days ago"],
])("says how long ago %s was: %s", (since, ago) => {
  expect(agoText(new Date(since), new Date("2026-12-24T09:00:00Z"))).toBe(ago)
})

it("puts what is late first, the earliest date first, then the newest", () => {
  const rows = [
    row("old", "2026-12-01T09:00:00Z"),
    row("late", "2026-12-20T09:00:00Z", "2026-12-22"),
    row("today", "2026-12-10T09:00:00Z", "2026-12-24"),
    row("later", "2026-12-02T09:00:00Z", "2026-12-20"),
    row("new", "2026-12-23T09:00:00Z"),
  ]

  expect(inOrder(rows, "2026-12-24").map(({ id }) => id)).toEqual([
    "later",
    "late",
    "new",
    "today",
    "old",
  ])
})
