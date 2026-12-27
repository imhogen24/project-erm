import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { plans, type Limit, type OwnLimits, type PlanKey } from "@/db/plans"

import { checkLimit, limitsOf, planInForce } from "./check-limit"

const TODAY = "2026-03-10"

const YESTERDAY = "2026-03-09"

const at = (time: string) => vi.setSystemTime(new Date(time))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  at(`${TODAY}T12:00:00Z`)
})

afterEach(() => {
  vi.useRealTimers()
})

const on = (
  plan: PlanKey,
  planEndsOn: string | null = null,
  ownLimits: OwnLimits = {}
) => ({ plan, planEndsOn, ownLimits })

const refused = (message: string) =>
  expect.objectContaining({
    name: "EngineError",
    code: "LIMIT_EXCEEDED",
    message,
  })

describe("one more", () => {
  it.each([
    ["Academy Free", on("academy_free"), "activeProjects", 0],
    ["Capstone Pro", on("capstone_pro"), "activeProjects", 2],
    ["Studio AI", on("studio_ai"), "activeProjects", 50],
    ["Academy Free", on("academy_free"), "studentsInTeam", 3],
    [
      "Academy Free with its own limit of 2",
      on("academy_free", null, { activeProjects: 2 }),
      "activeProjects",
      1,
    ],
    [
      "Capstone Pro that ends today",
      on("capstone_pro", TODAY),
      "activeProjects",
      1,
    ],
  ] as const)("is allowed on %s", (_name, workspace, limit, inUse) => {
    expect(() => checkLimit({ workspace, limit, inUse })).not.toThrow()
  })

  it.each([
    [
      "Academy Free",
      on("academy_free"),
      "activeProjects",
      1,
      "Academy Free allows 1 active project.",
    ],
    [
      "Capstone Pro",
      on("capstone_pro"),
      "activeProjects",
      3,
      "Capstone Pro allows 3 active projects.",
    ],
    [
      "Academy Free",
      on("academy_free"),
      "studentsInTeam",
      4,
      "Academy Free allows 4 students in a team.",
    ],
    [
      "Capstone Pro that ended yesterday",
      on("capstone_pro", YESTERDAY),
      "activeProjects",
      1,
      "Academy Free allows 1 active project.",
    ],
    [
      "a workspace over its limit since its plan ended",
      on("capstone_pro", YESTERDAY),
      "activeProjects",
      3,
      "Academy Free allows 1 active project.",
    ],
    [
      "Academy Free at its own limit of 2",
      on("academy_free", null, { activeProjects: 2 }),
      "activeProjects",
      2,
      "This workspace allows 2 active projects.",
    ],
  ] as const)("is refused on %s", (_name, workspace, limit, inUse, message) => {
    expect(() => checkLimit({ workspace, limit, inUse })).toThrow(
      refused(message)
    )
  })
})

describe("a feature", () => {
  it("is refused on a plan that does not include it", () => {
    expect(() =>
      checkLimit({ workspace: on("academy_free"), limit: "dataImport" })
    ).toThrow(refused("Academy Free does not include data import."))
  })

  it("is allowed on a plan that includes it", () => {
    expect(() =>
      checkLimit({ workspace: on("studio_ai"), limit: "aiHelpers" })
    ).not.toThrow()
  })

  // S1-CHK-02: Read-Only JSON, Bi-Dir JSON + Docs, JSON + AI Suite.
  it("matches the sheet's own check for data and AI", () => {
    const flags = Object.values(plans).map(({ limits }) => [
      limits.dataImport,
      limits.aiHelpers,
    ])

    expect(flags).toEqual([
      [false, false],
      [true, false],
      [true, true],
    ])
  })
})

describe("the plan in force", () => {
  it("is the stored plan to the last moment of its end date in UTC", () => {
    const workspace = on("capstone_pro", TODAY)

    at(`${TODAY}T23:59:59.999Z`)
    expect(planInForce(workspace).name).toBe("Capstone Pro")

    at("2026-03-11T00:00:00Z")
    expect(planInForce(workspace).name).toBe("Academy Free")
  })
})

it("each plan has its one-word name", () => {
  expect(Object.values(plans).map(({ shortName }) => shortName)).toEqual([
    "Free",
    "Pro",
    "AI",
  ])
})

describe("a workspace's limits", () => {
  it("keep its own value when the plan ends", () => {
    const workspace = on("capstone_pro", YESTERDAY, { activeProjects: 2 })

    expect(limitsOf(workspace)).toEqual({
      ...plans.academy_free.limits,
      activeProjects: 2,
    })
  })

  it("can have no limit of its own where the plan has one", () => {
    const workspace = on("academy_free", null, { activeProjects: null })

    expect(() =>
      checkLimit({ workspace, limit: "activeProjects", inUse: 50 })
    ).not.toThrow()
  })
})

// The issue's table of plans: Academy Free, Capstone Pro, Studio AI.
const table = {
  activeProjects: [1, 3, null],
  studentsInTeam: [4, null, null],
  machinesBesideProcess: [1, 1, 1],
  severalSupervisors: [false, true, true],
  dataImport: [false, true, true],
  pdfWithoutWatermark: [false, true, true],
  completenessCheck: [false, true, true],
  meetingCalendar: [false, true, true],
  emailBuilder: [false, true, true],
  aiHelpers: [false, false, true],
  aiMinutesSuggestions: [false, false, true],
  ownStandardsLibrary: [false, false, true],
  teamOverview: [false, false, true],
  clientPortal: [false, false, true],
  paysClosingFee: [true, false, false],
} satisfies Record<Limit, (number | boolean | null)[]>

it.each([
  ["Academy Free", plans.academy_free, 0],
  ["Capstone Pro", plans.capstone_pro, 1],
  ["Studio AI", plans.studio_ai, 2],
] as const)("%s has the limits the issue lists", (name, plan, column) => {
  expect(plan.name).toBe(name)
  expect(plan.limits).toEqual(
    Object.fromEntries(
      Object.entries(table).map(([limit, values]) => [limit, values[column]])
    )
  )
})
