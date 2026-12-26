import type { JsonObject } from "@imhogen/engine/db/schema"
import { listTools } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"

import { seededScreens } from "@/scripts/db/seed-data"
import { allGates } from "@/workbooks/gates"

import { gateProblems, type Gate, type GateCheck } from "./gate"
import { gateOf } from "./gates"
import {
  limitFields,
  limitsOfRoute,
  type LimitKey,
  type LimitsNow,
} from "./project-limits"

const screensOf = (workbook: string) =>
  listTools()
    .filter((tool) => tool.workbook === workbook)
    .map(({ id }) => id)

const limits: LimitsNow = {
  budget_cap: 4200,
  max_dry_mass: 65,
  min_safety_factor: 2,
}

const sheet = seededScreens[0]!.records.find(
  ({ toolId }) => toolId === "S2"
)!.values

const costing = (unitCost: number): JsonObject => ({
  parts: [{ name: "Frame", quantity: 1, unitMass: 10, unitCost }],
})

const run = (
  id: string,
  records: Record<string, JsonObject | undefined>,
  now: LimitsNow = limits
) =>
  gateOf("02A")
    .checks.find((check) => check.id === id)!
    .run({ records, limits: now })

describe("the sample checks of 02A", () => {
  it("C-1 passes only once the problem is Verified", () => {
    expect(run("C-1", { S1: { verificationStatus: "Verified" } })).toEqual({
      found: "Verified",
    })
    expect(
      run("C-1", { S1: { verificationStatus: "Needs Clarification" } })
    ).toEqual({
      found: "Needs Clarification",
      problem: "The problem statement is not verified yet.",
    })
    expect(run("C-1", {})).toEqual({
      found: "-",
      problem: "The problem statement is not verified yet.",
    })
  })

  it("C-2 compares the sheet's 18 parts, 4,125, with the cap", () => {
    expect(run("C-2", { S2: sheet })).toEqual({
      found: "GHS 4,125",
      note: "75 below the cap",
    })
  })

  it("C-2 fails over the cap, by how much, and passes at it", () => {
    expect(run("C-2", { S2: costing(4280) })).toEqual({
      found: "GHS 4,280",
      problem: "The parts cost GHS 4,280, GHS 80 over the budget cap.",
    })
    expect(run("C-2", { S2: costing(4200) })).toEqual({ found: "GHS 4,200" })
    expect(run("C-2", { S2: costing(4200.01) }).problem).toBe(
      "The parts cost GHS 4,200.01, GHS 0.01 over the budget cap."
    )
  })

  it("C-2 fails while the cap is not set, whatever the parts cost", () => {
    const unset = { ...limits, budget_cap: null }

    for (const S2 of [undefined, sheet, costing(1)]) {
      expect(run("C-2", { S2 }, unset).problem).toBe(
        "The budget cap is not set. Ask your supervisor to set it."
      )
    }
  })

  it("C-3 adds up the mass without what decimals leave behind", () => {
    expect(run("C-3", { S2: sheet })).toEqual({
      found: "57.6 kg",
      note: "7.4 below the limit",
    })
    expect(
      run("C-3", { S2: sheet }, { ...limits, max_dry_mass: 57.5 }).problem
    ).toBe("The parts weigh 57.6 kg, 0.1 kg over the maximum dry mass.")
    expect(
      run("C-3", { S2: sheet }, { ...limits, max_dry_mass: null }).problem
    ).toBe("The maximum dry mass is not set. Ask your supervisor to set it.")
  })

  it("no parts never pass", () => {
    for (const id of ["C-2", "C-3"]) {
      expect(run(id, { S2: { parts: [] } }).problem).toBe(
        "No parts are filled in yet."
      )
    }
  })

  it("says what is needed", () => {
    const needed = (now: LimitsNow) =>
      gateOf("02A").checks.map((check) => check.needed(now))

    expect(needed(limits)).toEqual([
      "Verified",
      "At most GHS 4,200",
      "At most 65 kg",
    ])
    expect(needed({ ...limits, budget_cap: null })[1]).toBe("Not set")
  })

  it("02B has none of its own", () => {
    expect(gateOf("02B")).toEqual({ checks: [], releases: [], signsFor: {} })
  })
})

describe("every gate", () => {
  it("names only screens and limits that exist", () => {
    expect(gateProblems(allGates, screensOf)).toEqual([])
  })

  it("is refused when it names one that does not, or an ID twice", () => {
    const check = {
      id: "X-1",
      check: "A check",
      screen: "S9",
      // SAFETY: a limit that does not exist, as a typing mistake that a cast hid.
      limits: ["no_such_limit" as LimitKey],
      needed: () => "",
      run: () => ({ found: "" }),
    } satisfies GateCheck

    const release = { id: "REL-01", deliverable: "Brief", owner: "PL" }

    const gate: Gate = {
      checks: [check, check],
      releases: [release, release],
      signsFor: {},
    }

    expect(gateProblems({ "02A": gate }, screensOf)).toEqual([
      "02A X-1 names no screen: S9",
      "02A X-1 names no limit: no_such_limit",
      "02A X-1 names no screen: S9",
      "02A X-1 names no limit: no_such_limit",
      "02A has two checks X-1",
      "02A has two release rows REL-01",
    ])
  })

  it("leaves out the supervisor's own sign-off, REL-05", () => {
    expect(gateOf("02A").releases).toEqual([
      {
        id: "REL-01",
        deliverable: "P1.1 Design Brief & System Boundary Canvas",
        owner: "PL / DE",
      },
      {
        id: "REL-02",
        deliverable: "P1.2–P1.5 Life Phase, System & Reg Reqs",
        owner: "DE / AN",
      },
    ])
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("the samples' checks and release list are not there", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { gateOf: inProduction } = await import("./gates")

    expect(inProduction("02A")).toMatchObject({
      checks: [],
      releases: [],
      signsFor: { PL: "Completeness and cycle plan" },
    })
  })
})

describe("the limits", () => {
  it("of product design are these three, and no other route has any", () => {
    expect(
      limitsOfRoute("AC-PD").map(({ name, unit, rule, startsOn }) => [
        name,
        unit,
        rule,
        startsOn,
      ])
    ).toEqual([
      ["Budget cap", "GHS", "at_most", null],
      ["Maximum dry mass", "kg", "at_most", null],
      ["Minimum safety factor", undefined, "at_least", 2],
    ])

    for (const track of ["AC-PR-A", "AC-PR-B", "AC-RD"] as const) {
      expect(limitsOfRoute(track)).toEqual([])
    }
  })

  it.each([
    ["4200", 4200],
    [" 4,200 ", 4200],
    ["1,234,567.5", 1234567.5],
    ["0.5", 0.5],
  ])("take %j as a number", (value, number) => {
    expect(limitFields.parse({ value, reason: "Agreed" }).value).toBe(number)
  })

  it.each(["", "0", "-5", "abc", "1e9", "4,2", "0.0000001", "9".repeat(400)])(
    "refuse %j",
    (value) => {
      expect(
        limitFields.safeParse({ value, reason: "Agreed" }).error?.issues[0]
          ?.message
      ).toBe("Enter a number above 0.")
    }
  )
})
