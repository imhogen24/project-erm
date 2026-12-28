import { describe, expect, it } from "vitest"

import type { FailedTest } from "@/db/project-lists"

import { TEST_VS_SPEC } from "@/lib/tool-id"

import { countOf, dateRefusal, passRefusal } from "./failed-tests"

const screen = { toolId: TEST_VS_SPEC, name: "Test vs Spec & ECO" }

const test = (id: string, more: Partial<FailedTest> = {}): FailedTest => ({
  id,
  name: "A test",
  kind: "Performance",
  needed: "0",
  found: "1",
  screen,
  why: "No seal.",
  next: "Add one.",
  ...more,
})

const failing: { id: string; problem?: string }[] = [
  { id: "G-6.6" },
  { id: "G-6.8", problem: "Not passed: TST-06." },
]

const work = {
  listsTests: true,
  isFilledIn: true,
  checks: failing,
  mayStillFail: ["G-6.8"],
  tests: [test("TST-06")],
}

describe("whether a phase is ready for a thesis-only pass, the date aside", () => {
  it("is, once every failure is explained", () => {
    expect(passRefusal(work)).toBeUndefined()
  })

  it.each<[string, Partial<typeof work>, string]>([
    [
      "in a workbook that lists no tests",
      { listsTests: false },
      "This phase cannot get a thesis-only pass.",
    ],
    [
      "when every check passes",
      { checks: [{ id: "G-6.6" }, { id: "G-6.8" }] },
      "Every check passes now. Submit for review.",
    ],
    [
      "when a check that is not marked fails",
      {
        checks: [
          { id: "G-6.6", problem: "Not passed: FIT-02." },
          ...work.checks,
        ],
      },
      "G-6.6 must pass first.",
    ],
    [
      "when nobody marked the failing check",
      { mayStillFail: [] },
      "G-6.8 must pass first.",
    ],
    [
      "when a safety test failed, even explained",
      { tests: [test("TST-04", { kind: "Safety" }), test("TST-06")] },
      "TST-04 is a safety test. It must pass first.",
    ],
    [
      "when a safety test was not run",
      { tests: [test("TST-04", { kind: "Safety", found: undefined })] },
      "TST-04 is a safety test. It must pass first.",
    ],
    [
      "when the first text is missing",
      { tests: [test("TST-01"), test("TST-06", { why: undefined })] },
      "Explain TST-06 first.",
    ],
    [
      "when the second text is missing",
      { tests: [test("TST-06", { next: undefined })] },
      "Explain TST-06 first.",
    ],
    [
      "when no failed test is listed",
      { tests: [] },
      "This phase cannot be submitted yet.",
    ],
    [
      "when a screen or the release list is not complete",
      { isFilledIn: false },
      "This phase cannot be submitted yet.",
    ],
  ])("is not %s", (_, changed, message) => {
    expect(passRefusal({ ...work, ...changed })).toBe(message)
  })
})

describe("the date", () => {
  it.each([
    ["2026-12-14", "2026-12-13T23:59:59Z", false],
    ["2026-12-14", "2026-12-14T00:00:00Z", true],
    ["2026-12-14", "2027-02-01T09:00:00Z", true],
  ])("%s is reached at %s: %s", (target, now, isReached) => {
    expect(dateRefusal(target, new Date(now))).toBe(
      isReached ? undefined : "A thesis-only pass is possible from 14 Dec 2026."
    )
  })

  it("is never reached without one", () => {
    expect(dateRefusal(undefined, new Date())).toBeDefined()
  })
})

it("counts what failed and what was not run", () => {
  expect(countOf([test("A"), test("B", { found: undefined }), test("C")])).toBe(
    "2 failed, 1 not run"
  )
})
