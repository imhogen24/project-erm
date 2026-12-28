import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { listTools } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { seededScreens } from "@/scripts/db/seed-data"
import { activityColumns, operatorColumns } from "@/workbooks/02A/fixed-rows"
import {
  ASSY_TREE,
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_BOM,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
  TRANSFORMATION,
} from "@/lib/tool-id"
import { sampleAssyTreeSaved, sampleMasterBomSaved } from "@/samples/parts"
import { allGates } from "@/workbooks/gates"

import { gateProblems, type Gate, type GateCheck, type GateUse } from "./gate"
import { gateOf } from "./gates"
import {
  limitFieldsOf,
  limitsOfRoute,
  type LimitKey,
  type LimitsNow,
} from "./project-limits"

const limits: LimitsNow = {
  budget_cap: 4200,
  max_dry_mass: 65,
  min_safety_factor: 2,
  min_believe_score: 0.8,
  min_first_mode: 30,
  mesh_change_limit: 5,
  hand_calc_difference_limit: 5,
  prototype_budget_cap: 4500,
  max_build_hours: 50,
  target_pce: 35,
  min_process_steps: 8,
  target_oee: 65,
  min_workstations: 5,
  balance_closure_limit: 0.5,
  seasonal_margin: 15,
  site_power_supply: 120,
  site_water_supply: 6,
  peak_startup_factor: 1.15,
  water_storage_time: 6,
  generator_size_factor: 1.25,
  spare_plc_channels: 20,
  min_maintenance_clearance: 1.2,
  simulation_error_limit: 5,
  target_throughput: 1000,
  min_problems: 3,
  min_stakeholders: 4,
  min_research_questions: 4,
  min_calibrated_instruments: 4,
  min_field_readings: 6,
  min_searches: 4,
  min_unique_records: 50,
  min_included_sources: 8,
  min_evidence_rows: 6,
  min_benchmark_options: 4,
  min_benchmark_criteria: 6,
  min_feasibility_requirements: 6,
  min_subsystems: 5,
  capex_ceiling: 265_000,
  min_average_trl: 4.5,
  max_payback_years: 2,
  sensitivity_shift: 10,
}

// As it is saved, with the IDs the app gives.
const sampleOf = (screen: string) =>
  withGivenIds(
    screen,
    undefined,
    seededScreens[0]!.records.find(({ toolId }) => toolId === screen)!.values
  )

const sheet = sampleMasterBomSaved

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
  gateOf(id.startsWith("G-5.") ? "02E" : "02A")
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

describe("G-1.3, the specification", () => {
  const check = (spec?: JsonObject) => run("G-1.3", { [MASTER_SPEC]: spec })

  it("passes with the sheet's sample", () => {
    expect(check(sampleOf(MASTER_SPEC))).toEqual({ found: "0" })
  })

  it("names each specification with a gap", () => {
    const one = withCell(MASTER_SPEC, "specifications", 3, { unit: "" })

    const two = {
      ...one,
      specifications: rowsOf
        .parse(one.specifications)
        .map((row, index) => (index === 8 ? { ...row, method: "tbd" } : row)),
    }

    expect(check(two)).toEqual({
      found: "2",
      problem: "Incomplete: DS-004, DS-009.",
    })
  })

  it("names five at most, then how many more", () => {
    const { specifications } = sampleOf(MASTER_SPEC)

    const gaps = rowsOf
      .parse(specifications)
      .map((row, index) => (index < 8 ? { ...row, priority: "" } : row))

    expect(check({ specifications: gaps })).toEqual({
      found: "8",
      problem: "Incomplete: DS-001, DS-002, DS-003, DS-004, DS-005 and 3 more.",
    })
  })

  it("does not pass with none", () => {
    for (const spec of [undefined, { specifications: [] }]) {
      expect(check(spec).problem).toBe("No specifications are filled in yet.")
    }
  })
})

describe("G-1.4, the conflicts", () => {
  const check = (spec?: JsonObject) => run("G-1.4", { [MASTER_SPEC]: spec })

  it("passes with the sheet's sample", () => {
    expect(check(sampleOf(MASTER_SPEC))).toEqual({ found: "0" })
  })

  it.each<[string, JsonObject]>([
    ["Open", { status: "Open" }],
    ["on No", { verified: "No" }],
    ["with neither picked", { status: "", verified: "" }],
  ])("fails for one %s", (_, cell) => {
    expect(check(withCell(MASTER_SPEC, "conflicts", 1, cell))).toEqual({
      found: "1",
      problem: "Not settled: CNF-02.",
    })
  })

  it("does not pass with none", () => {
    expect(check().problem).toBe("No conflicts are filled in yet.")
  })
})

describe("G-1.6, the requirements", () => {
  const sample = {
    [LIFE_PHASE_REQS]: sampleOf(LIFE_PHASE_REQS),
    [SYSTEM_REQS]: sampleOf(SYSTEM_REQS),
    [ENV_REG_REQS]: sampleOf(ENV_REG_REQS),
  }

  const without = (row: number) => ({
    requirements: rowsOf
      .parse(sample[LIFE_PHASE_REQS]!.requirements)
      .filter((_, index) => index !== row),
  })

  it("passes with the sheet's sample, which has none for the first life phase", () => {
    expect(run("G-1.6", sample)).toEqual({ found: "32 of 32" })
  })

  it.each([
    [LIFE_PHASE_REQS, 0, "LP-001"],
    [SYSTEM_REQS, 3, "SR-004"],
    [ENV_REG_REQS, 7, "ER-008"],
  ])("fails while one of %s is a draft", (screen, row, id) => {
    expect(
      run("G-1.6", {
        ...sample,
        [screen]: withCell(screen, "requirements", row, { status: "Draft" }),
      })
    ).toEqual({ found: "31 of 32", problem: `Not verified: ${id}.` })
  })

  it("fails without the only requirement of a life phase, by its name", () => {
    expect(run("G-1.6", { ...sample, [LIFE_PHASE_REQS]: without(10) })).toEqual(
      { found: "31 of 31", problem: "No requirement for: 9. Storage / Idle." }
    )
    // Another of the five on operation still covers it.
    expect(
      run("G-1.6", { ...sample, [LIFE_PHASE_REQS]: without(0) }).problem
    ).toBeUndefined()
  })

  it("says both when both are wrong", () => {
    expect(
      run("G-1.6", {
        ...sample,
        [LIFE_PHASE_REQS]: without(10),
        [SYSTEM_REQS]: withCell(SYSTEM_REQS, "requirements", 3, {
          status: "Draft",
        }),
      }).problem
    ).toBe("Not verified: SR-004. No requirement for: 9. Storage / Idle.")
  })

  it("fails with nothing filled in", () => {
    expect(run("G-1.6", {}).problem).toBe(
      "No requirement for: 2. Material Sourcing, 3. Mfg / Fabrication, 4. Assembly, 5. Transportation, 6. Installation and 4 more."
    )
  })
})

describe("the checks of 02E", () => {
  it("G-5.2 compares the sheet's 18 parts, 4,125, with the cap", () => {
    expect(run("G-5.2", { [MASTER_BOM]: sheet })).toEqual({
      found: "GHS 4,125",
      note: "75 below the cap",
    })
  })

  it("G-5.2 fails over the cap, by how much, and passes at it", () => {
    expect(run("G-5.2", { [MASTER_BOM]: costing(4280) })).toEqual({
      found: "GHS 4,280",
      problem: "The parts cost GHS 4,280, GHS 80 over the budget cap.",
    })
    expect(run("G-5.2", { [MASTER_BOM]: costing(4200) })).toEqual({
      found: "GHS 4,200",
    })
    expect(run("G-5.2", { [MASTER_BOM]: costing(4200.01) }).problem).toBe(
      "The parts cost GHS 4,200.01, GHS 0.01 over the budget cap."
    )
  })

  it("G-5.2 fails while the cap is not set, whatever the parts cost", () => {
    const unset = { ...limits, budget_cap: null }

    for (const bom of [undefined, sheet, costing(1)]) {
      expect(run("G-5.2", { [MASTER_BOM]: bom }, unset).problem).toBe(
        "The budget cap is not set. Ask your supervisor to set it."
      )
    }
  })

  it("G-5.3 adds up the mass without what decimals leave behind", () => {
    expect(run("G-5.3", { [MASTER_BOM]: sheet })).toEqual({
      found: "57.6 kg",
      note: "7.4 below the limit",
    })
    expect(
      run("G-5.3", { [MASTER_BOM]: sheet }, { ...limits, max_dry_mass: 57.5 })
        .problem
    ).toBe("The parts weigh 57.6 kg, 0.1 kg over the maximum dry mass.")
    expect(
      run("G-5.3", { [MASTER_BOM]: sheet }, { ...limits, max_dry_mass: null })
        .problem
    ).toBe("The maximum dry mass is not set. Ask your supervisor to set it.")
  })

  it("no parts never pass G-5.2 or G-5.3", () => {
    for (const id of ["G-5.2", "G-5.3"]) {
      expect(run(id, { [MASTER_BOM]: { parts: [] } }).problem).toBe(
        "No parts are filled in yet."
      )
    }
  })

  it("passes G-5.1, G-5.4 and G-5.5 on the sheet's sample", () => {
    const records = {
      [MASTER_BOM]: sheet,
      [ASSY_TREE]: sampleAssyTreeSaved,
    }

    expect(run("G-5.1", records)).toEqual({
      found: "18 parts, 11 made, 7 bought",
    })
    expect(run("G-5.4", records)).toEqual({ found: "3 of 3" })
    expect(run("G-5.5", records)).toEqual({
      found: "15 of 15 nodes, 18 of 18 parts",
    })
  })

  it("says what is needed", () => {
    const needed = (workbook: "02A" | "02E", now: LimitsNow) =>
      gateOf(workbook).checks.map((check) => [check.id, check.needed(now)])

    expect(needed("02A", limits)).toEqual([
      ["G-1.1", "17 of 17"],
      ["G-1.2", "20 of 20"],
      ["G-1.3", "0"],
      ["G-1.4", "0"],
      ["G-1.5", "7 of 7 steps, 5 of 5 cycles"],
      ["G-1.6", "All verified"],
    ])
    expect(needed("02E", limits)).toEqual([
      ["G-5.1", "At least 18 parts, every one complete"],
      ["G-5.2", "At most GHS 4,200"],
      ["G-5.3", "At most 65 kg"],
      ["G-5.4", "Every hotspot of the fourth phase has a complete row on Yes"],
      [
        "G-5.5",
        "At least 15 nodes, each complete, matching and locked, and every part in the tree",
      ],
      ["G-5.6", "At least 8 drawings, each complete and Ready for QA"],
      ["G-5.7", "At least 6 checks, each closed, and every focus area checked"],
    ])
    expect(needed("02E", { ...limits, budget_cap: null })[1]![1]).toBe(
      "Not set"
    )
  })

  it("a phase with no screens has none", () => {
    expect(gateOf("03G")).toEqual({ checks: [], releases: [], signsFor: {} })
  })
})

describe("the results of the feasibility and sample screens", () => {
  it.each([
    ["04E", "04E-P5.4", "Feasible", undefined],
    ["04E", "04E-P5.4", "Conditionally Feasible", undefined],
    ["04E", "04E-P5.4", "Not Currently Feasible", "not_feasible"],
    [
      "04E",
      "04E-P5.4",
      "Insufficient Evidence to Conclude",
      "not_enough_evidence",
    ],
    ["04F", "S5", "Supported", undefined],
    ["04F", "S5", "Refuted", "disproved"],
  ] as const)("%s %s says %s", (workbook, screen, verdict, result) => {
    expect(gateOf(workbook).result!({ [screen]: { verdict } })).toEqual(
      result && { result, found: verdict, screen }
    )
    expect(gateOf(workbook).result!({})).toBeUndefined()
  })
})

describe("the checks and the failed tests of the sample prototype", () => {
  const work = (tests: JsonObject[]) => ({
    records: { S6: { tests } },
    limits,
  })

  const ofTests = gateOf("02F").checks.filter(({ screen }) => screen === "S6")

  const all = (result: string) =>
    Array.from({ length: 6 }, (): JsonObject => ({ result }))

  const found = (given: ReturnType<typeof work>) =>
    ofTests.map(({ run }) => run(given))

  it("count what passed, naming the rest", () => {
    expect(found(work(all("Pass")))).toEqual([{ found: "6 of 6" }])
    expect(found(work(all("Not run")))).toEqual([
      {
        found: "0 of 6",
        problem:
          "Not passed: TST-01, TST-02, TST-03, TST-04, TST-05 and 1 more.",
      },
    ])
    // Never one of the kit, the build or the safety.
    expect(
      gateOf("02F").checks.flatMap(({ id, mayStillFail }) =>
        mayStillFail ? [id] : []
      )
    ).toEqual(["C-2"])
  })

  it("list those that failed or were not run, and none that is not answered", () => {
    const tests: JsonObject[] = [
      { measured: "88%", result: "Fail" },
      { result: "Not run", measured: "" },
      { result: "Fail" },
      { result: "Not run" },
      {},
      { result: "Pass" },
    ]

    expect(
      gateOf("02F").failedTests!(work(tests)).map(({ id, kind, found }) => [
        id,
        kind,
        found,
      ])
    ).toEqual([
      ["TST-01", "Performance", "88%"],
      ["TST-02", "Performance", undefined],
      ["TST-03", "Performance", "Failed"],
      ["TST-04", "Safety", undefined],
    ])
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
      alsoScreens: ["S99"],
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
      "02A X-1 names no screen: S99",
      "02A X-1 names no limit: no_such_limit",
      "02A X-1 names no screen: S9",
      "02A X-1 names no screen: S99",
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
      screen: TRANSFORMATION,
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
    expect(problemsOf("02B", { ...objective, screen: MASTER_BOM })).toEqual([
      `02B uses 02A-P1.1 primaryObjective on no screen: ${MASTER_BOM}`,
    ])
    expect(
      problemsOf("02A", {
        screen: DESIGN_BRIEF,
        tool: TRANSFORMATION,
        field: "stages",
      })
    ).toEqual(["02A uses 02B-P3a stages, which is not in an earlier phase"])
    // Its own phase is no earlier one, and neither is one of another route.
    expect(
      problemsOf("02B", {
        screen: TRANSFORMATION,
        tool: TRANSFORMATION,
        field: "stages",
      })
    ).toEqual(["02B uses 02B-P3a stages, which is not in an earlier phase"])
    expect(problemsOf("03A", { ...objective, screen: TRANSFORMATION })).toEqual(
      [
        "03A uses 02A-P1.1 primaryObjective on no screen: 02B-P3a",
        "03A uses 02A-P1.1 primaryObjective, which is not in an earlier phase",
      ]
    )
  })

  it("is refused when a check may still fail, or failed tests are listed, where neither may", () => {
    const check: GateCheck = {
      id: "X-1",
      check: "Every test passed",
      screen: "S6",
      limits: [],
      mayStillFail: true,
      needed: () => "",
      run: () => ({ found: "" }),
    }

    const gate: Gate = { checks: [check], releases: [], signsFor: {} }
    const listing: Gate = { ...gate, failedTests: () => [] }

    expect(gateProblems({ "02F": listing }, listTools())).toEqual([])
    expect(gateProblems({ "02F": gate }, listTools())).toEqual([
      "02F X-1 may still fail, but no failed tests are listed",
    ])

    const in02E = { ...listing, checks: [{ ...check, screen: MASTER_BOM }] }

    expect(gateProblems({ "02E": in02E }, listTools())).toEqual([
      "02E X-1 may never still fail",
      "02E may not list failed tests",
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
        id: "REL-03",
        deliverable: "P1.6 Master Design Specification",
        owner: "PL / DE",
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

  it("the gate of a finished workbook is there, and none of a sample", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { gateOf: inProduction } = await import("./gates")

    for (const workbook of [
      "02A",
      "02B",
      "02C",
      "02D",
      "02E",
      "03A",
      "03B",
      "03C",
      "04A",
      "04B",
    ] as const) {
      const { checks, releases } = inProduction(workbook)

      expect(checks).toHaveLength(gateOf(workbook).checks.length)
      expect(releases).toEqual(gateOf(workbook).releases)
    }

    expect(inProduction("03C").checks).toHaveLength(7)

    // Nor the result of a sample screen.
    for (const workbook of ["02F", "04F"] as const) {
      expect(inProduction(workbook)).toEqual({
        checks: [],
        releases: [],
        signsFor: {},
      })
    }

    expect(gateOf("02F").failedTests).toBeDefined()
    expect(gateOf("04E").result).toBeDefined()
    expect(gateOf("04F").result).toBeDefined()
  })
})

describe("the limits", () => {
  it("of product design are these, and of the route not built yet none", () => {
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
      ["Minimum Believe score", undefined, "at_least", 0.8],
      ["Minimum first natural frequency", "Hz", "at_least", 30],
      ["Mesh change limit", "%", "below", 5],
      ["Hand calculation difference limit", "%", "at_most", 5],
      ["Prototype budget cap", "GHS", "at_most", null],
      ["Maximum build hours", "h", "at_most", 50],
    ])

    expect(
      limitsOfRoute("AC-PR-B").map(({ name, unit, rule, startsOn, range }) => [
        name,
        unit,
        rule,
        startsOn,
        range,
      ])
    ).toEqual([
      ["Balance closure limit", "%", "at_most", 0.5, { from: 0.1, to: 5 }],
      ["Seasonal margin", "%", "at_least", 15, { from: 1, to: 100 }],
      ["Site power supply", "kVA", "at_most", null, undefined],
      ["Site water supply", "m³/hr", "at_most", null, undefined],
      ["Peak startup factor", undefined, "at_least", 1.15, { from: 1, to: 3 }],
      ["Water storage time", "hours", "at_least", 6, { from: 1, to: 72 }],
      [
        "Generator size factor",
        undefined,
        "at_least",
        1.25,
        { from: 1, to: 3 },
      ],
      ["Spare PLC channels", "%", "at_least", 20, { from: 1, to: 100 }],
      [
        "Minimum maintenance clearance",
        "m",
        "at_least",
        1.2,
        { from: 0.5, to: 5 },
      ],
      ["Simulation error limit", "%", "at_most", 5, { from: 0.1, to: 5 }],
      ["Target throughput", "kg/hr", "at_least", null, undefined],
    ])
  })

  it.each([
    ["4200", 4200],
    [" 4,200 ", 4200],
    ["1,234,567.5", 1234567.5],
    ["0.5", 0.5],
  ])("take %j as a number", (value, number) => {
    expect(
      limitFieldsOf("budget_cap").parse({ value, reason: "Agreed" }).value
    ).toBe(number)
  })

  it.each(["", "0", "-5", "abc", "1e9", "4,2", "0.0000001", "9".repeat(400)])(
    "refuse %j",
    (value) => {
      expect(
        limitFieldsOf("budget_cap").safeParse({
          value,
          reason: "Agreed",
        }).error?.issues[0]?.message
      ).toBe("Enter a number above 0.")
    }
  )
})
