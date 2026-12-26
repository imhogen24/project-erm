import type { JsonObject } from "@imhogen/engine/db/schema"
import { listTools } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { seededScreens } from "@/scripts/db/seed-data"
import { activityColumns, operatorColumns } from "@/workbooks/02A/fixed-rows"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  PLAN_AND_STRATEGY,
} from "@/lib/tool-id"
import { allGates } from "@/workbooks/gates"

import { gateProblems, type Gate, type GateCheck, type GateUse } from "./gate"
import { gateOf } from "./gates"
import {
  limitFields,
  limitsOfRoute,
  type LimitKey,
  type LimitsNow,
} from "./project-limits"

const limits: LimitsNow = {
  budget_cap: 4200,
  max_dry_mass: 65,
  min_safety_factor: 2,
}

const sampleOf = (screen: string) =>
  seededScreens[0]!.records.find(({ toolId }) => toolId === screen)!.values

const sheet = sampleOf("S2")

const rowsOf = z.array(z.record(z.string(), z.json()))

// The sheet's sample with one cell changed.
const withCell = (
  screen: string,
  table: string,
  row: number,
  cell: JsonObject
): JsonObject => {
  const sample = sampleOf(screen)

  return {
    ...sample,
    [table]: rowsOf
      .parse(sample[table])
      .map((each, index) => (index === row ? { ...each, ...cell } : each)),
  }
}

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

describe("G-1.1, the design brief", () => {
  const check = (brief?: JsonObject) => run("G-1.1", { [DESIGN_BRIEF]: brief })

  it("passes with the sheet's sample", () => {
    expect(check(sampleOf(DESIGN_BRIEF))).toEqual({ found: "17 of 17" })
  })

  it.each(["Draft", "Needs Clarification", undefined])(
    "fails while a text is %s, by its name",
    (status) => {
      expect(
        check({ ...sampleOf(DESIGN_BRIEF), gapIdentifiedStatus: status ?? "" })
      ).toEqual({
        found: "16 of 17",
        problem: "Not verified yet: Gap Identified.",
      })
    }
  )

  it("fails for a stakeholder on No and a boundary on Open", () => {
    const no = withCell(DESIGN_BRIEF, "stakeholders", 1, { verified: "No" })
    const open = withCell(DESIGN_BRIEF, "boundary", 3, { status: "Open" })

    expect(check(no).problem).toBe("Not verified yet: 2. Buyer / Sponsor.")
    expect(check(open).problem).toBe(
      "Not verified yet: Living Thing / Operator."
    )
    expect(check({ ...no, gapIdentifiedStatus: "Draft" })).toEqual({
      found: "15 of 17",
      problem: "Not verified yet: Gap Identified, 2. Buyer / Sponsor.",
    })
  })

  it("names five at most, then how many more", () => {
    const { boundary, stakeholders, ...texts } = sampleOf(DESIGN_BRIEF)

    expect(check({ ...texts, stakeholders: stakeholders! })).toEqual({
      found: "13 of 17",
      problem:
        "Not verified yet: Material Input/Output, Energy Input/Output, Information Input/Output, Living Thing / Operator.",
    })
    expect(check({ ...texts, boundary: boundary! }).problem).toBe(
      "Not verified yet: 1. Primary Operator / User, 2. Buyer / Sponsor, 3. Maintenance / Service, 4. Manufacturer / Fab, 5. Regulator / Standards and 1 more."
    )
    expect(check()).toMatchObject({
      found: "0 of 17",
      problem: expect.stringMatching(/Primary Objective and 12 more\.$/),
    })
  })
})

describe("G-1.2, the life phases", () => {
  const check = (phases?: JsonObject) =>
    run("G-1.2", { [LIFE_PHASE_ANALYSIS]: phases })

  it("passes with the sheet's sample", () => {
    expect(check(sampleOf(LIFE_PHASE_ANALYSIS))).toEqual({ found: "20 of 20" })
  })

  it.each([
    ...activityColumns.map(({ key }) => ["activities", key]),
    ...operatorColumns.map(({ key }) => ["operators", key]),
  ])("fails with one cell of %s empty: %s", (table, key) => {
    expect(
      check(withCell(LIFE_PHASE_ANALYSIS, table!, 8, { [key!]: " " }))
    ).toEqual({
      found: "19 of 20",
      problem: "Not mapped yet: 9. Storage / Idle.",
    })
  })

  it("names a phase that both tables miss once", () => {
    expect(check()).toEqual({
      found: "0 of 20",
      problem:
        "Not mapped yet: 1. Planning & Design, 2. Material Sourcing, 3. Mfg / Fabrication, 4. Assembly, 5. Transportation and 5 more.",
    })
  })
})

describe("G-1.5, the work plan", () => {
  const check = (plan?: JsonObject, weeks?: JsonObject) =>
    run("G-1.5", { [PLAN_AND_STRATEGY]: plan, [CYCLE_PLAN]: weeks })

  const plan = sampleOf(PLAN_AND_STRATEGY)
  const weeks = sampleOf(CYCLE_PLAN)

  it("passes with the sheet's sample, without the supervisor's own step", () => {
    expect(check(plan, weeks)).toEqual({
      found: "7 of 7 steps, 5 of 5 cycles",
    })
  })

  it.each(["Not Started", "In Progress"])(
    "fails while a step is %s, by its name",
    (status) => {
      expect(
        check(withCell(PLAN_AND_STRATEGY, "steps", 3, { status }), weeks)
      ).toEqual({
        found: "6 of 7 steps, 5 of 5 cycles",
        problem: "Not done yet: P2.4 Task Allocation.",
      })
    }
  )

  it.each<[string, JsonObject]>([
    ["ends before it starts", { endWeek: 2 }],
    ["starts before the one above ends", { startWeek: 1 }],
    ["has no weeks", { startWeek: null }],
    ["has no hours", { hours: null }],
    ["has nobody who leads", { leadRole: "" }],
  ])("fails while a cycle %s", (_, cell) => {
    expect(check(plan, withCell(CYCLE_PLAN, "cycles", 1, cell))).toEqual({
      found: "7 of 7 steps, 4 of 5 cycles",
      problem: "Not done yet: CATK2 (Concepts).",
    })
  })

  it("fails with nothing filled in", () => {
    expect(check().found).toBe("0 of 7 steps, 0 of 5 cycles")
    expect(check().problem).toBeDefined()
  })
})

describe("the sample checks of 02A", () => {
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
      "17 of 17",
      "20 of 20",
      "7 of 7 steps, 5 of 5 cycles",
      "At most GHS 4,200",
      "At most 65 kg",
    ])
    expect(needed({ ...limits, budget_cap: null })[3]).toBe("Not set")
  })

  it("02B has none of its own", () => {
    expect(gateOf("02B")).toEqual({ checks: [], releases: [], signsFor: {} })
  })
})

describe("the results of the sample screens", () => {
  it.each([
    ["04E", "S4", "Feasible", undefined],
    ["04E", "S4", "Conditionally Feasible", undefined],
    ["04E", "S4", "Not Currently Feasible", "not_feasible"],
    ["04E", "S4", "Insufficient Evidence to Conclude", "not_enough_evidence"],
    ["04F", "S5", "Supported", undefined],
    ["04F", "S5", "Refuted", "disproved"],
  ] as const)("%s %s says %s", (workbook, screen, verdict, result) => {
    expect(gateOf(workbook).result!({ [screen]: { verdict } })).toEqual(
      result && { result, found: verdict, screen }
    )
    expect(gateOf(workbook).result!({})).toBeUndefined()
  })
})

describe("every gate", () => {
  it("names only screens, limits and fields that exist", () => {
    expect(gateProblems(allGates, listTools())).toEqual([])
  })

  it("is refused when it names one that does not, or an ID twice", () => {
    const check = {
      id: "X-1",
      check: "A check",
      screen: "S9",
      alsoScreen: "S8",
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

    expect(gateProblems({ "02A": gate }, listTools())).toEqual([
      "02A X-1 names no screen: S9",
      "02A X-1 names no screen: S8",
      "02A X-1 names no limit: no_such_limit",
      "02A X-1 names no screen: S9",
      "02A X-1 names no screen: S8",
      "02A X-1 names no limit: no_such_limit",
      "02A has two checks X-1",
      "02A has two release rows REL-01",
    ])
  })

  it("is refused when it uses a field that does not exist, or one of a later phase", () => {
    const problemsOf = (workbook: string, ...uses: GateUse[]) =>
      gateProblems(
        { [workbook]: { checks: [], releases: [], signsFor: {}, uses } },
        listTools()
      )

    const objective = {
      screen: "S3",
      tool: DESIGN_BRIEF,
      field: "primaryObjective",
    }

    expect(problemsOf("02B", objective)).toEqual([])
    expect(problemsOf("02B", { ...objective, field: "objective" })).toEqual([
      "02B uses 02A-P1.1 objective, which does not exist",
    ])
    expect(problemsOf("02B", { ...objective, tool: "02A-P9.9" })).toEqual([
      "02B uses 02A-P9.9 primaryObjective, which does not exist",
    ])
    expect(problemsOf("02B", { ...objective, screen: "S2" })).toEqual([
      "02B uses 02A-P1.1 primaryObjective on no screen: S2",
    ])
    expect(
      problemsOf("02A", { screen: "S2", tool: "S3", field: "concept" })
    ).toEqual(["02A uses S3 concept, which is not in an earlier phase"])
    // Its own phase is no earlier one, and neither is one of another route.
    expect(
      problemsOf("02B", { screen: "S3", tool: "S3", field: "concept" })
    ).toEqual(["02B uses S3 concept, which is not in an earlier phase"])
    expect(problemsOf("03A", { ...objective, screen: "S3" })).toEqual([
      "03A uses 02A-P1.1 primaryObjective on no screen: S3",
      "03A uses 02A-P1.1 primaryObjective, which is not in an earlier phase",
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
      {
        id: "REL-04",
        deliverable: "P2.1–P2.2 Strategy & CATK1–5 Cycle Plan",
        owner: "PL",
      },
    ])
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("the checks and release list of an unfinished workbook are not there", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { gateOf: inProduction } = await import("./gates")

    expect(inProduction("02A")).toMatchObject({
      checks: [],
      releases: [],
      signsFor: { PL: "Completeness and cycle plan" },
    })

    // Nor the result of a sample screen.
    for (const workbook of ["04E", "04F"] as const) {
      expect(inProduction(workbook)).toEqual({
        checks: [],
        releases: [],
        signsFor: {},
      })
      expect(gateOf(workbook).result).toBeDefined()
    }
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
