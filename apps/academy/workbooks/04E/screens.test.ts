import type { JsonObject } from "@imhogen/engine/db/schema"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { gateOf } from "@/lib/gates"
import { limitedRowProblems, withLimitedRows } from "@/lib/limited-rows"
import { liveValues } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitOf,
  limitsOfRoute,
  startingLimits,
  type LimitsNow,
} from "@/lib/project-limits"
import {
  REQS_AND_CONSTRAINTS,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import {
  feasibilityAnswers,
  sampleRequirements,
  sampleSubsystems,
  sampleTradeStudy,
} from "@/scripts/db/seed-feasibility"

import { approachCosts, averageLevels } from "./feasibility"

type Phase = Record<string, JsonObject>

type Change = (phase: Phase) => Phase

const rowsOf = z.array(z.record(z.string(), z.json()))

const LIMITS: LimitsNow = { ...startingLimits, capex_ceiling: 265_000 }

// The three screens as they are saved, with the IDs the app gives.
const SAMPLE: Phase = Object.fromEntries(
  (
    [
      [REQS_AND_CONSTRAINTS, sampleRequirements],
      [SUBSYSTEMS_AND_TRL, sampleSubsystems],
      [TRADE_STUDY_AND_SUPPLY, sampleTradeStudy],
    ] as const
  ).map(([toolId, values]) => [toolId, withGivenIds(toolId, undefined, values)])
)

const screenOf = {
  requirements: REQS_AND_CONSTRAINTS,
  approaches: REQS_AND_CONSTRAINTS,
  subsystems: SUBSYSTEMS_AND_TRL,
  gaps: SUBSYSTEMS_AND_TRL,
  costs: TRADE_STUDY_AND_SUPPLY,
  readiness: TRADE_STUDY_AND_SUPPLY,
} as const

type Table = keyof typeof screenOf

const rows =
  (
    table: Table,
    change: (rows: z.output<typeof rowsOf>) => JsonObject[]
  ): Change =>
  (phase) => {
    const toolId = screenOf[table]

    return {
      ...phase,
      [toolId]: {
        ...phase[toolId],
        [table]: change(rowsOf.parse(phase[toolId]![table])),
      },
    }
  }

const cell = (table: Table, id: string, change: JsonObject) =>
  rows(table, (all) =>
    all.map((row) => (row.id === id ? { ...row, ...change } : row))
  )

const without = (table: Table, ...ids: string[]) =>
  rows(table, (all) => all.filter(({ id }) => !ids.includes(String(id))))

const added = (table: Table, row: JsonObject) =>
  rows(table, (all) => [...all, row])

const capacity =
  (value: number | null): Change =>
  (phase) => ({
    ...phase,
    [TRADE_STUDY_AND_SUPPLY]: {
      ...phase[TRADE_STUDY_AND_SUPPLY],
      capacity: value,
    },
  })

const FOURTH = {
  id: "SOL-04",
  concept: "Electric Heat-Pump Dryer",
  architecture: "Closed-loop heat pump",
  capex: 300_000,
  strength: "No flue gas",
  risk: "Grid outages",
  selected: "Excluded",
}

const after = (...changes: Change[]) =>
  changes.reduce<Phase>((phase, change) => change(phase), SAMPLE)

const shown = (toolId: string, phase: Phase, limits = LIMITS) =>
  liveValues(toolId, phase[toolId]!, { records: phase, limits })!

const run = (id: string, phase: Phase, limits = LIMITS) =>
  gateOf("04E")
    .checks.find((each) => each.id === id)!
    .run({ records: phase, limits })

const problemOf = (id: string, ...changes: Change[]) =>
  run(id, after(...changes)).problem

const withPhaseOptions = (toolId: string, phase: Phase) => {
  const tool = getTool(toolId)!

  return {
    ...tool,
    fields: tool.fields.map((field) =>
      field.type !== "table"
        ? field
        : {
            ...field,
            columns: field.columns.map((column) =>
              column.type !== "select" || !Array.isArray(column.optionsFrom)
                ? column
                : {
                    ...column,
                    options: [
                      ...column.options,
                      ...column.optionsFrom.flatMap(({ tool: source, ...of }) =>
                        source && phase[source]
                          ? ownRowOptions([of], phase[source])
                          : []
                      ),
                    ],
                  }
            ),
          }
    ),
  }
}

const messagesOn = (toolId: string, phase: Phase) =>
  typedProblems(toolId, phase[toolId]!, withPhaseOptions(toolId, phase), {
    records: phase,
    limits: LIMITS,
  }).map(({ field, row, column, message }) => [field, row, column, message])

// The app's own messages on P5.1. The picks of earlier phases are the page's to read.
const messagesOnP51 = (...changes: Change[]) =>
  messagesOn(REQS_AND_CONSTRAINTS, after(...changes)).filter(
    ([, , column]) => column !== "upstream" && column !== "option"
  )

// A row of the comparison as the page shows it.
const costRow = (id: string, phase: Phase, limits = LIMITS) =>
  rowsOf
    .parse(shown(TRADE_STUDY_AND_SUPPLY, phase, limits).costs)
    .find((row) => row.id === id)

const costOf = (id: string, phase: Phase) =>
  approachCosts(
    { records: phase, limits: LIMITS },
    phase[TRADE_STUDY_AND_SUPPLY]
  ).find((each) => each.id === id)!

describe("P5.1 Req & Constraints", () => {
  it("counts the sample as the sheet does", () => {
    expect(shown(REQS_AND_CONSTRAINTS, SAMPLE)).toEqual({
      metOrConditional: "6 of 6",
      blockers: "0",
    })
  })

  it.each([
    [{ status: "Not Met" }, "5 of 6", "1"],
    [{ blocker: "Yes" }, "6 of 6", "1"],
    [{ status: "Not Met", blocker: "Yes" }, "5 of 6", "1"],
    [{ status: "Unverified" }, "5 of 6", "0"],
    // Not finished.
    [{ method: " " }, "5 of 6", "0"],
    [{ blocker: "" }, "5 of 6", "0"],
    // Optional.
    [{ upstream: "" }, "6 of 6", "0"],
  ])("with %j on a row has %s and %s blockers", (change, met, blockers) => {
    expect(
      shown(REQS_AND_CONSTRAINTS, after(cell("requirements", "REQ-04", change)))
    ).toEqual({ metOrConditional: met, blockers })
  })

  it("adds up the blockers of two rows", () => {
    expect(
      shown(
        REQS_AND_CONSTRAINTS,
        after(
          cell("requirements", "REQ-01", { status: "Not Met", blocker: "Yes" }),
          cell("requirements", "REQ-02", { blocker: "Yes" })
        )
      ).blockers
    ).toBe("2")
  })

  it.each([0, -1])("refuses %d as CAPEX", (capex) => {
    expect(messagesOnP51(cell("approaches", "SOL-02", { capex }))).toEqual([
      ["approaches", 1, "capex", "This must be more than 0."],
    ])
  })

  it.each([
    ["SOL-02", 1, "Primary"],
    ["SOL-02", 1, "Baseline"],
  ])("refuses %s as a second choice", (id, row, selected) => {
    const change = cell("approaches", id, { selected })
    const second = selected === "Primary" ? row : 2

    expect(messagesOnP51(change)).toEqual([
      [
        "approaches",
        second,
        "selected",
        `Only one approach can be ${selected}.`,
      ],
    ])
    expect(problemOf("CHK-01", change)).toBe(
      `Pick one approach as ${selected}.`
    )
  })

  it("names both approaches with the same concept", () => {
    const same = expect.stringContaining("the same Candidate Concept as")

    expect(
      messagesOnP51(
        cell("approaches", "SOL-02", {
          concept: " hybrid solar-thermal + biomass gasifier ",
        })
      )
    ).toEqual([
      ["approaches", 0, "concept", same],
      ["approaches", 1, "concept", same],
    ])
  })

  it("asks for its least number of approaches", () => {
    expect(messagesOnP51(without("approaches", "SOL-02"))).toEqual([
      ["approaches", undefined, undefined, "Add at least 3 rows."],
    ])
  })
})

describe("P5.2 Subsystems & TRL", () => {
  it("counts the sample as the sheet does", () => {
    const { subsystems, ...totals } = shown(SUBSYSTEMS_AND_TRL, SAMPLE)

    expect(totals).toEqual({
      assessedApproach: "SOL-01 Hybrid Solar-Thermal + Biomass Gasifier",
      averageCurrentTrl: "5.50",
      averageTargetTrl: "6.67",
      subsystemsWithGap: "6 of 6",
      gapsRouted: "4 of 4",
    })
    expect(rowsOf.parse(subsystems).map(({ gap }) => gap)).toEqual([
      "1",
      "2",
      "1",
      "1",
      "1",
      "1",
    ])
    expect(averageLevels(SAMPLE[SUBSYSTEMS_AND_TRL])).toEqual({
      current: 5.5,
      target: 6.666667,
    })
  })

  it.each([
    ["none is Primary", cell("approaches", "SOL-01", { selected: "Fallback" })],
    ["two are Primary", cell("approaches", "SOL-02", { selected: "Primary" })],
  ])("assesses no approach while %s", (_, change) => {
    expect(shown(SUBSYSTEMS_AND_TRL, after(change)).assessedApproach).toBe("-")
  })

  it("leaves a row that is not finished out of the averages", () => {
    expect(
      shown(
        SUBSYSTEMS_AND_TRL,
        after(cell("subsystems", "SUB-02", { supply: "" }))
      )
    ).toMatchObject({
      averageCurrentTrl: "5.80",
      averageTargetTrl: "6.80",
      subsystemsWithGap: "5 of 6",
    })
    expect(
      shown(
        SUBSYSTEMS_AND_TRL,
        after(rows("subsystems", () => [{ id: "SUB-01" }]))
      )
    ).toMatchObject({
      averageCurrentTrl: "-",
      averageTargetTrl: "-",
      subsystemsWithGap: "0 of 1",
      subsystems: [{ gap: "-" }],
    })
  })

  it("counts no gap where the target is the current level", () => {
    const change = cell("subsystems", "SUB-06", { target: 7 })

    expect(messagesOn(SUBSYSTEMS_AND_TRL, after(change))).toEqual([])
    expect(shown(SUBSYSTEMS_AND_TRL, after(change)).subsystemsWithGap).toBe(
      "5 of 6"
    )
  })

  it.each([10, 0, -1, 6.5])("refuses %d as a level", (level) => {
    const message = "Enter a whole number from 1 to 9."

    for (const column of ["current", "target"]) {
      const change = cell("subsystems", "SUB-01", { [column]: level })

      expect(messagesOn(SUBSYSTEMS_AND_TRL, after(change))).toEqual([
        ["subsystems", 0, column, message],
      ])
      expect(problemOf("CHK-02", change)).toBe("Not complete yet: SUB-01.")
    }
  })

  it("refuses a target below the current level", () => {
    const change = cell("subsystems", "SUB-01", { target: 5 })

    expect(messagesOn(SUBSYSTEMS_AND_TRL, after(change))).toEqual([
      [
        "subsystems",
        0,
        "target",
        "The target cannot be below the current TRL.",
      ],
    ])
    expect(shown(SUBSYSTEMS_AND_TRL, after(change))).toMatchObject({
      averageCurrentTrl: "5.40",
      subsystemsWithGap: "5 of 6",
    })
  })

  it("keeps the pick of a removed subsystem, and says it is gone", () => {
    const change = without("subsystems", "SUB-02")

    expect(messagesOn(SUBSYSTEMS_AND_TRL, after(change))).toEqual([
      ["gaps", 0, "linked", "SUB-02 is not one of the options"],
    ])
    expect(shown(SUBSYSTEMS_AND_TRL, after(change)).gapsRouted).toBe("3 of 4")
    expect(problemOf("CHK-02", change)).toBe("Only 3 of 4 gaps are complete.")
  })

  it.each([
    ["Routed to P7", "4 of 4"],
    ["Closed", "4 of 4"],
    ["Open", "3 of 4"],
  ])("with a gap on %s has %s", (status, count) => {
    expect(
      shown(SUBSYSTEMS_AND_TRL, after(cell("gaps", "GAP-F01", { status })))
        .gapsRouted
    ).toBe(count)
  })
})

describe("P5.3 Trade Study & Supply", () => {
  it("works out the sample as the sheet does", () => {
    const { costs, readiness, ...totals } = shown(
      TRADE_STUDY_AND_SUPPLY,
      SAMPLE
    )

    expect(totals).toEqual({ readinessPassed: "5 of 5" })
    expect(rowsOf.parse(readiness).map(({ gate }) => gate)).toEqual(
      Array.from({ length: 5 }, () => "Pass")
    )
    expect(costs).toEqual([
      {
        id: "SOL-01",
        concept: "Hybrid Solar-Thermal + Biomass Gasifier",
        capex: "245,000",
        delta: "-20,000",
        fuel: 58,
        annual: "139,200",
        savings: "328,800",
        payback: "0.75",
        withinCap: "Yes",
      },
      {
        id: "SOL-02",
        concept: "Pure Biomass Gasifier Flash Dryer",
        capex: "185,000",
        delta: "-80,000",
        fuel: 92,
        annual: "220,800",
        savings: "247,200",
        payback: "0.75",
        withinCap: "Yes",
      },
      {
        id: "SOL-03",
        concept: "Diesel-Fired Direct-Heat Flash Dryer",
        capex: "220,000",
        delta: "-45,000",
        fuel: 195,
        annual: "468,000",
        savings: "0",
        payback: "-",
        withinCap: "Yes",
      },
    ])
    expect(costOf("SOL-01", SAMPLE).payback).toBe(0.745134)
    expect(costOf("SOL-02", SAMPLE).payback).toBe(0.748382)
    expect(costOf("SOL-03", SAMPLE).payback).toBeUndefined()
  })

  it.each([
    [265_000, 0, true, 0.805961],
    [270_000, 5_000, false, 0.821168],
  ])(
    "with a CAPEX of %d has a delta of %d",
    (capex, delta, isWithinCap, payback) => {
      const phase = after(cell("approaches", "SOL-01", { capex }))

      expect(costOf("SOL-01", phase)).toMatchObject({
        delta,
        isWithinCap,
        payback,
      })
      expect(costRow("SOL-01", phase)!.withinCap).toBe(
        isWithinCap ? "Yes" : "No"
      )
    }
  )

  it.each([
    [150, 108_000, 2.268519, "2.27"],
    [195, 0, "Never", "Never"],
    [200, -12_000, "Never", "Never"],
  ])(
    "with a fuel cost of %d saves %d",
    (fuel, savings, payback, paybackShown) => {
      const phase = after(cell("costs", "SOL-01", { fuel }))

      expect(costOf("SOL-01", phase)).toMatchObject({ savings, payback })
      expect(costRow("SOL-01", phase)!.payback).toBe(paybackShown)
    }
  )

  it("compares amounts without what adding decimals leaves behind", () => {
    const phase = after(cell("approaches", "SOL-01", { capex: 0.1 + 0.2 }))

    const [first] = approachCosts(
      { records: phase, limits: { ...LIMITS, capex_ceiling: 0.3 } },
      phase[TRADE_STUDY_AND_SUPPLY]
    )

    expect(first).toMatchObject({ delta: 0, isWithinCap: true })
  })

  it("judges no CAPEX while the ceiling is not set", () => {
    expect(startingLimits.capex_ceiling).toBeNull()
    expect(costRow("SOL-01", SAMPLE, startingLimits)).toMatchObject({
      delta: "-",
      withinCap: "-",
      savings: "328,800",
    })
  })

  it("shows - for what misses a part", () => {
    expect(costRow("SOL-01", after(capacity(null)))).toMatchObject({
      capex: "245,000",
      annual: "-",
      savings: "-",
      payback: "-",
    })
    expect(
      costRow("SOL-01", after(cell("approaches", "SOL-01", { capex: null })))
    ).toMatchObject({
      capex: "-",
      delta: "-",
      withinCap: "-",
      savings: "328,800",
      payback: "-",
    })

    for (const change of [
      cell("costs", "SOL-03", { fuel: null }),
      cell("approaches", "SOL-03", { selected: "Excluded" }),
      cell("approaches", "SOL-02", { selected: "Baseline" }),
    ]) {
      expect(costRow("SOL-01", after(change))).toMatchObject({
        annual: "139,200",
        savings: "-",
        payback: "-",
      })
    }
  })

  it("takes a fuel cost of 0, and none below it", () => {
    const free = cell("costs", "SOL-01", { fuel: 0 })
    const below = cell("costs", "SOL-01", { fuel: -1 })

    expect(costRow("SOL-01", after(free))).toMatchObject({
      annual: "0",
      savings: "468,000",
    })
    expect(messagesOn(TRADE_STUDY_AND_SUPPLY, after(free))).toEqual([])
    expect(messagesOn(TRADE_STUDY_AND_SUPPLY, after(below))).toEqual([
      ["costs", 0, "fuel", "This cannot be below 0."],
    ])
    expect(costRow("SOL-01", after(below))!.annual).toBe("-")
    expect(problemOf("CHK-03", below)).toBe("Fuel cost missing: SOL-01.")
  })

  it.each([0, -2400])("refuses %d as capacity", (value) => {
    expect(messagesOn(TRADE_STUDY_AND_SUPPLY, after(capacity(value)))).toEqual([
      ["capacity", undefined, undefined, "This must be more than 0."],
    ])
    expect(problemOf("CHK-03", capacity(value))).toBe(
      "Fill in the target capacity."
    )
  })

  it("moves no number of another approach when one is removed", () => {
    const left = after(
      without("approaches", "SOL-02"),
      without("costs", "SOL-02")
    )

    for (const id of ["SOL-01", "SOL-03"]) {
      expect(costRow(id, left)).toEqual(costRow(id, SAMPLE))
    }
  })

  it.each([
    ["Verified", "Pass", "5 of 5"],
    ["Conditional", "Pass", "5 of 5"],
    ["Unverified", "Fail", "4 of 5"],
  ])("with a row on %s says %s", (status, gate, count) => {
    const values = shown(
      TRADE_STUDY_AND_SUPPLY,
      after(cell("readiness", "OPS-02", { status }))
    )

    expect(rowsOf.parse(values.readiness)[1]!.gate).toBe(gate)
    expect(values.readinessPassed).toBe(count)
  })

  it("passes no row that is not finished, and says nothing of an empty one", () => {
    const values = shown(
      TRADE_STUDY_AND_SUPPLY,
      after(
        cell("readiness", "OPS-02", { owner: "" }),
        added("readiness", { id: "OPS-06", status: "Unverified" })
      )
    )

    expect(values.readinessPassed).toBe("4 of 6")
    expect(rowsOf.parse(values.readiness)[5]!.gate).toBe("-")
  })
})

describe("a new screen", () => {
  it("says nothing is wrong", () => {
    const empty = {
      [REQS_AND_CONSTRAINTS]: {
        requirements: Array.from({ length: 6 }, () => ({
          status: "Unverified",
        })),
        approaches: [{}, {}, {}],
      },
      [SUBSYSTEMS_AND_TRL]: {
        subsystems: [{}, {}, {}, {}, {}],
        gaps: Array.from({ length: 4 }, () => ({ status: "Open" })),
      },
      [TRADE_STUDY_AND_SUPPLY]: {
        costs: [],
        readiness: Array.from({ length: 5 }, () => ({ status: "Unverified" })),
      },
    }

    for (const toolId of Object.keys(empty)) {
      expect(messagesOn(toolId, empty)).toEqual([])
    }
  })
})

describe("the checks of 04E", () => {
  it("pass with the sample", () => {
    expect(run("CHK-01", SAMPLE)).toEqual({
      found: "6 requirements, 3 approaches",
    })
    expect(run("CHK-02", SAMPLE)).toEqual({ found: "6 subsystems, 4 gaps" })
    expect(run("CHK-03", SAMPLE)).toEqual({
      found: "3 approaches, 5 readiness rows",
    })
  })

  it("pass with a bad result, which the team can submit too", () => {
    const bad = after(
      cell("requirements", "REQ-04", { status: "Not Met", blocker: "Yes" }),
      cell("approaches", "SOL-01", { capex: 900_000 }),
      cell("subsystems", "SUB-01", { current: 1, target: 1 }),
      cell("gaps", "GAP-F01", { status: "Open" }),
      cell("costs", "SOL-01", { fuel: 400 }),
      cell("readiness", "OPS-02", { status: "Unverified" })
    )

    for (const id of ["CHK-01", "CHK-02", "CHK-03"]) {
      expect(run(id, bad).problem, id).toBeUndefined()
    }
  })

  it.each<[string, string, Change[]]>([
    [
      "CHK-01",
      "Only 5 of 6 requirements are complete.",
      [cell("requirements", "REQ-04", { method: "" })],
    ],
    [
      "CHK-01",
      "Only 2 of 3 approaches are complete.",
      [cell("approaches", "SOL-02", { capex: 0 })],
    ],
    [
      "CHK-01",
      "Not complete yet: REQ-07, SOL-04.",
      [
        added("requirements", { id: "REQ-07" }),
        added("approaches", { id: "SOL-04" }),
      ],
    ],
    [
      "CHK-01",
      "Pick one approach as Primary.",
      [
        cell("approaches", "SOL-01", { selected: "Fallback" }),
        cell("approaches", "SOL-03", { selected: "Fallback" }),
      ],
    ],
    [
      "CHK-01",
      "Pick one approach as Baseline.",
      [cell("approaches", "SOL-03", { selected: "Excluded" })],
    ],
    [
      "CHK-02",
      "Only 4 of 5 subsystems are complete.",
      [without("subsystems", "SUB-05", "SUB-06")],
    ],
    [
      "CHK-02",
      "Only 3 of 4 gaps are complete.",
      [cell("gaps", "GAP-F04", { impact: "" })],
    ],
    [
      "CHK-02",
      "Not complete yet: SUB-06.",
      [cell("subsystems", "SUB-06", { path: "" })],
    ],
    [
      "CHK-03",
      "Only 4 of 5 readiness rows are complete.",
      [cell("readiness", "OPS-01", { risk: "" }), capacity(null)],
    ],
    [
      "CHK-03",
      "Not complete yet: OPS-06.",
      [added("readiness", { id: "OPS-06" }), capacity(null)],
    ],
    [
      "CHK-03",
      "Fill in the target capacity.",
      [capacity(null), cell("costs", "SOL-01", { fuel: null })],
    ],
    // P5.3 as it was saved, before the fourth approach was there.
    ["CHK-03", "Fuel cost missing: SOL-04.", [added("approaches", FOURTH)]],
    [
      "CHK-03",
      "Only 0 of 3 approaches are complete.",
      [rows("approaches", () => [])],
    ],
  ])("%s says %s", (id, message, changes) => {
    expect(problemOf(id, ...changes)).toBe(message)
  })

  it("does not ask for the cost of an approach that was removed", () => {
    expect(run("CHK-03", after(without("approaches", "SOL-02")))).toEqual({
      found: "2 approaches, 5 readiness rows",
    })
  })

  it("fail before anything is saved", () => {
    for (const { run: check } of gateOf("04E").checks) {
      expect(check({ records: {}, limits: LIMITS }).problem).toBeDefined()
    }
  })

  it("follow the limits of the project", () => {
    const limits = {
      ...LIMITS,
      min_feasibility_requirements: 7,
      min_subsystems: 8,
    }

    expect(run("CHK-01", SAMPLE, limits).problem).toBe(
      "Only 6 of 7 requirements are complete."
    )
    expect(run("CHK-02", SAMPLE, limits).problem).toBe(
      "Only 6 of 8 subsystems are complete."
    )
    expect(
      limitedRowProblems(
        REQS_AND_CONSTRAINTS,
        SAMPLE[REQS_AND_CONSTRAINTS]!,
        limits
      )
    ).toEqual([{ field: "requirements", message: "Add at least 7 rows." }])
    expect(
      withLimitedRows(getTool(SUBSYSTEMS_AND_TRL)!, limits).fields.find(
        ({ key }) => key === "subsystems"
      )
    ).toMatchObject({ leastRows: 8 })
  })
})

describe("the limits of 04E", () => {
  it("are on the research route alone", () => {
    const keys = [
      "min_feasibility_requirements",
      "min_subsystems",
      "capex_ceiling",
    ] as const

    for (const key of keys) {
      expect(limitOf(key).tracks).toEqual(["AC-RD"])
      expect(limitsOfRoute("AC-RD").map((limit) => limit.key)).toContain(key)
    }

    expect(limitOf(keys[0])).toMatchObject({
      name: "Minimum feasibility requirements",
      rule: "at_least",
      startsOn: 6,
    })
    expect(limitOf(keys[1])).toMatchObject({
      name: "Minimum subsystems",
      rule: "at_least",
      startsOn: 5,
    })
    expect(limitOf(keys[2])).toMatchObject({
      name: "CAPEX ceiling",
      unit: "GHS",
      rule: "at_most",
      startsOn: null,
    })
  })

  it.each([
    ["min_feasibility_requirements", "1", true],
    ["min_feasibility_requirements", "50", true],
    ["min_feasibility_requirements", "51", false],
    ["min_subsystems", "0", false],
    ["min_subsystems", "2.5", false],
    ["capex_ceiling", "265,000", true],
    ["capex_ceiling", "0", false],
  ])("take %s as %s: %s", (key, value, isTaken) => {
    expect(
      limitFieldsOf(key).safeParse({ value, reason: "Agreed in class." })
        .success
    ).toBe(isTaken)
  })
})

describe("the answers that go with a verdict", () => {
  it.each([
    ["Feasible", "6 of 6", "0", "4 of 4", "5 of 5"],
    ["Conditionally Feasible", "6 of 6", "0", "4 of 4", "5 of 5"],
    ["Insufficient Evidence to Conclude", "5 of 6", "0", "3 of 4", "5 of 5"],
    ["Not Currently Feasible", "5 of 6", "1", "4 of 4", "4 of 5"],
  ])("are complete for %s", (verdict, met, blockers, routed, passed) => {
    const phase: Phase = Object.fromEntries(
      feasibilityAnswers(verdict, "Why.").map(({ toolId, values }) => [
        toolId,
        withGivenIds(toolId, undefined, values),
      ])
    )

    for (const { id, run: check } of gateOf("04E").checks) {
      expect(check({ records: phase, limits: LIMITS }).problem, id).toBe(
        undefined
      )
    }

    for (const toolId of Object.keys(phase)) {
      expect(messagesOn(toolId, phase), toolId).toEqual([])
    }

    expect(shown(REQS_AND_CONSTRAINTS, phase)).toEqual({
      metOrConditional: met,
      blockers,
    })
    expect(shown(SUBSYSTEMS_AND_TRL, phase).gapsRouted).toBe(routed)
    expect(shown(TRADE_STUDY_AND_SUPPLY, phase).readinessPassed).toBe(passed)
    expect(phase["04E-P5.4"]).toMatchObject({ verdict })
    expect(JSON.stringify(phase).includes("Conditional")).toBe(
      verdict !== "Feasible"
    )
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("has the four screens in order, the five checks, the release rows and the bad results", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { gateOf: gateIn } = await import("@/lib/gates")
    const { registeredTools } = await import("@/lib/tools")
    const { workbookTools } = await import("@/server/workbook-tools")

    const expected = ["04E-P5.1", "04E-P5.2", "04E-P5.3", "04E-P5.4"]

    expect(
      registeredTools
        .filter(({ workbook }) => workbook === "04E")
        .map(({ id }) => id)
    ).toEqual(expected)
    expect(workbookTools["04E"]).toEqual(expected)

    const gate = gateIn("04E")

    expect(gate.checks.map(({ id }) => id)).toEqual([
      "CHK-01",
      "CHK-02",
      "CHK-03",
      "CHK-04",
      "CHK-05",
    ])
    expect(gate.releases.map(({ id }) => id)).toEqual([
      "REL-01",
      "REL-02",
      "REL-03",
      "REL-04",
    ])
    expect(
      gate.result?.({ "04E-P5.4": { verdict: "Not Currently Feasible" } })
    ).toEqual({
      result: "not_feasible",
      found: "Not Currently Feasible",
      screen: "04E-P5.4",
    })
    expect(
      gate.result?.({
        "04E-P5.4": { verdict: "Insufficient Evidence to Conclude" },
      })
    ).toEqual({
      result: "not_enough_evidence",
      found: "Insufficient Evidence to Conclude",
      screen: "04E-P5.4",
    })
  })
})
