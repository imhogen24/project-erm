import type { JsonObject } from "@imhogen/engine/db/schema"
import { cellLabel, isUsed } from "@imhogen/engine/fields/used-cells"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { startingLimits } from "@/lib/project-limits"
import { CONSTR_REQS, MATH_GROUPS } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import { usesOf } from "@/server/phases/phase-uses"

const samples: Record<string, JsonObject> = Object.fromEntries(
  [
    [CONSTR_REQS, sampleConstrReqs] as const,
    [MATH_GROUPS, sampleMathGroups] as const,
  ].map(([id, sample]) => [id, withGivenIds(id, undefined, sample)])
)

// The sample with some rows of a table changed, or without those that are undefined.
const withRows = (
  screen: string,
  table: string,
  change: (row: JsonObject, id: string) => JsonObject | undefined
): JsonObject => ({
  ...samples[screen],
  [table]: tableOf(samples[screen], table).flatMap(
    (row) => change(row, String(row.id)) ?? []
  ),
})

const run = (
  id: string,
  changed: Record<string, JsonObject> = {},
  minimum = 2
) =>
  gateOf("02C")
    .checks.find((check) => check.id === id)!
    .run({
      records: { ...samples, ...changed },
      limits: { ...startingLimits, min_safety_factor: minimum },
    })

describe("the checks", () => {
  it.each([
    ["G-3.1", "15 of 15"],
    ["G-3.2", "6 of 6"],
    ["G-3.3", "14 of 14"],
    ["G-3.4", "8 of 8"],
  ])("%s passes with the sheet's sample", (id, found) => {
    expect(run(id)).toEqual({ found })
  })

  it("say what is needed", () => {
    expect(
      gateOf("02C").checks.map(({ id, needed }) => [id, needed(startingLimits)])
    ).toEqual([
      ["G-3.1", "At least 12, all complete"],
      ["G-3.2", "At least 6, all verified"],
      ["G-3.3", "At least 8, all verified"],
      ["G-3.4", "At least 8, all pass. Safety factor at least 2.0"],
      ["G-3.5", "At least 6 zones, all locked, within allowed size"],
      ["G-3.6", "Not set"],
      ["G-3.7", "At least 10, all complete. Not set"],
      ["G-3.8", "At least 6, all clean"],
      ["G-3.9", "5 of 5"],
    ])
  })

  it("G-3.1 names the requirements that are not complete, and too few of them", () => {
    const gaps = withRows(CONSTR_REQS, "requirements", (row, id) =>
      id === "RQN-04"
        ? { ...row, tolerance: "TBD" }
        : id === "RQN-09"
          ? { ...row, links: "" }
          : row
    )

    expect(run("G-3.1", { [CONSTR_REQS]: gaps })).toEqual({
      found: "13 of 15",
      problem: "Not complete: RQN-04, RQN-09.",
    })

    const eleven = withRows(CONSTR_REQS, "requirements", (row, id) =>
      id > "RQN-11" ? undefined : row
    )

    expect(run("G-3.1", { [CONSTR_REQS]: eleven })).toEqual({
      found: "11 of 11",
      problem: "11 of 12 requirements.",
    })
  })

  it("G-3.1 names five at most, then how many more", () => {
    const gaps = withRows(CONSTR_REQS, "requirements", (row, id) =>
      id > "RQN-07" ? { ...row, method: "" } : row
    )

    expect(run("G-3.1", { [CONSTR_REQS]: gaps }).problem).toBe(
      "Not complete: RQN-08, RQN-09, RQN-10, RQN-11, RQN-12 and 3 more."
    )
  })

  it("G-3.2 names a load that is pending, and one with no design load", () => {
    const changed = (change: JsonObject) =>
      run("G-3.2", {
        [CONSTR_REQS]: withRows(CONSTR_REQS, "loads", (row, id) =>
          id === "LD-05" ? { ...row, ...change } : row
        ),
      })

    const failed = { found: "5 of 6", problem: "Not verified: LD-05." }

    expect(changed({ status: "Pending" })).toEqual(failed)
    expect(changed({ factor: 0.8 })).toEqual(failed)
    expect(
      run("G-3.2", {
        [CONSTR_REQS]: withRows(CONSTR_REQS, "loads", (row, id) =>
          id === "LD-05" ? undefined : row
        ),
      })
    ).toEqual({ found: "5 of 5", problem: "5 of 6 loads." })
  })

  it("G-3.3 names a group that is in progress, and too few of them", () => {
    expect(
      run("G-3.3", {
        [MATH_GROUPS]: withRows(MATH_GROUPS, "groups", (row, id) =>
          id === "CG-11" ? { ...row, status: "WIP" } : row
        ),
      })
    ).toEqual({ found: "13 of 14", problem: "Not verified: CG-11." })
    expect(
      run("G-3.3", {
        [MATH_GROUPS]: withRows(MATH_GROUPS, "groups", (row, id) =>
          id > "CG-07" ? undefined : row
        ),
      }).problem
    ).toBe("7 of 8 groups.")
  })

  it("G-3.4 says what is wrong with each calculation", () => {
    const changes = new Map<string, JsonObject>([
      ["MM-4", { bendingMoment: 272 }],
      ["MM-6", { limit: 0.1 }],
      ["MM-8", { speed: "" }],
    ])

    expect(
      run("G-3.4", {
        [MATH_GROUPS]: withRows(MATH_GROUPS, "calculations", (row, id) => ({
          ...row,
          ...changes.get(id),
        })),
      })
    ).toEqual({
      found: "5 of 8",
      problem:
        "Not passed: MM-4 has a safety factor of 1.997, below 2.0. MM-6 is over its limit. MM-8 is not complete.",
    })

    const others = new Map<string, JsonObject>([
      ["MM-5", { shellRadius: 150.5 }],
      ["MM-8", { limit: 30 }],
    ])

    expect(
      run("G-3.4", {
        [MATH_GROUPS]: withRows(MATH_GROUPS, "calculations", (row, id) =>
          id === "MM-7" ? undefined : { ...row, ...others.get(id) }
        ),
      }).problem
    ).toBe(
      "7 of 8 calculations. Not passed: MM-5 has no clearance. MM-8 is under its limit."
    )
  })

  it("G-3.4 says five at most, then how many more", () => {
    expect(
      run("G-3.4", {
        [MATH_GROUPS]: withRows(MATH_GROUPS, "calculations", (row) => ({
          ...row,
          equation: "",
        })),
      }).problem
    ).toBe(
      "Not passed: MM-1 is not complete. MM-2 is not complete. MM-3 is not complete. MM-4 is not complete. MM-5 is not complete and 3 more."
    )
  })

  it("G-3.4 follows the minimum safety factor", () => {
    expect(run("G-3.4", {}, 2.5)).toEqual({
      found: "7 of 8",
      problem: "Not passed: MM-2 has a safety factor of 2.042, below 2.5.",
    })
  })

  it.each(["G-3.1", "G-3.2", "G-3.3", "G-3.4"])(
    "%s fails with nothing filled in",
    (id) => {
      expect(run(id, { [CONSTR_REQS]: {}, [MATH_GROUPS]: {} }).problem).toMatch(
        /^0 of \d+ /
      )
    }
  )

  it("say what each role signs for", () => {
    expect(gateOf("02C").signsFor).toEqual({
      DE: "Requirements, groups, preliminary layout and parts list",
      AN: "Loads and calculations",
      CA: "CAD, clashes and DFMA",
    })
  })

  it("count as using what decides the winner, and what the lists pick from", () => {
    const used = usesOf("02C").map(({ tool, field }) => `${tool} ${field}`)

    expect(used).toEqual(
      expect.arrayContaining([
        "02B-P4.1 matrix",
        "02B-P4.2 concepts",
        "02B-P4.2 path",
        "02B-P4.3 believe",
        "02B-P4.3 pugh",
        "02B-P3b functions",
        "02B-P3b evokedFunctions",
        "02B-P4.4-4.5 organs",
      ])
    )
  })
})

const calculations = () => {
  const table = getTool(MATH_GROUPS)!.fields.find(
    ({ key }) => key === "calculations"
  )

  if (table?.type !== "table") {
    throw new Error("The calculations are a table")
  }

  return table
}

describe("a card of a calculation", () => {
  const cardOf = (row: Record<string, string>) =>
    calculations()
      .columns.filter((column) => column.usedWhen && isUsed(column, row))
      .map((column) => cellLabel(column, row))

  it.each([
    [
      "Surface speed, V = π·D·N / 60",
      ["Diameter (mm)", "Speed (rpm)", "At most (m/s)"],
    ],
    [
      "Shaft torque, T = P / (2π·N / 60)",
      ["Power (W)", "Speed (rpm)", "Allowable (N·m)"],
    ],
    [
      "Torsional stress in a solid shaft, τ = T·r / J",
      ["Diameter (mm)", "Torque (N·m)", "Allowable (MPa)"],
    ],
    [
      "Bending stress in a solid shaft, σ = M·c / I",
      ["Diameter (mm)", "Bending moment (N·m)", "Allowable (MPa)"],
    ],
    [
      "Radial clearance, c = R_shell − R_drum − runout",
      [
        "Shell inner radius (mm)",
        "Drum radius (mm)",
        "Runout (mm)",
        "Target clearance (mm)",
        "At most (mm from the target)",
      ],
    ],
    [
      "Beam deflection at mid-span, δ = P·L³ / (48·E·I)",
      [
        "Load (N)",
        "Span (mm)",
        "Elastic modulus E (GPa)",
        "Second moment of area I (mm⁴)",
        "At most (mm)",
      ],
    ],
    [
      "Tipping stability, SF = M_restoring / M_overturning",
      ["Restoring moment (N·m)", "Overturning moment (N·m)"],
    ],
    [
      "Bearing life, L10 = (C / P)³·10⁶ / (60·N·1000)",
      [
        "Dynamic rating C (kN)",
        "Bearing load P (kN)",
        "Speed (rpm)",
        "At least (k-hrs)",
      ],
    ],
  ])("of %s asks only for its own inputs", (equation, labels) => {
    expect(cardOf({ equation })).toEqual(labels)
  })

  it.each([
    ["Safety factor", "Allowable"],
    ["At most", "At most"],
    ["At least", "At least"],
    ["", "Limit"],
  ])("of the team's own, checked by %s, asks for its %s", (ownCheck, limit) => {
    expect(cardOf({ equation: "Own calculation", ownCheck })).toEqual([
      "Equation",
      "Calculated Result",
      "Unit",
      "Check",
      limit,
    ])
  })

  it("asks for nothing before an equation is picked", () => {
    expect(cardOf({})).toEqual([])
  })
})

describe("what the page says as it is typed", () => {
  const said = (screen: string, payload: JsonObject) =>
    typedProblems(screen, payload, getTool(screen)!, {
      limits: startingLimits,
      records: {},
    }).map(({ message }) => message)

  it("is how many rows are missing", () => {
    const one = (screen: string, table: string) =>
      said(screen, {
        ...samples[screen],
        [table]: tableOf(samples[screen], table).slice(0, 1),
      })

    expect(one(CONSTR_REQS, "requirements")).toContain("Add at least 12 rows.")
    expect(one(CONSTR_REQS, "loads")).toContain("Add at least 6 rows.")
    expect(one(MATH_GROUPS, "groups")).toContain("Add at least 8 rows.")
    expect(one(MATH_GROUPS, "calculations")).toContain("Add at least 8 rows.")
  })

  it("names the pick of a removed calculation", () => {
    expect(
      said(
        MATH_GROUPS,
        withRows(MATH_GROUPS, "calculations", (row, id) =>
          id === "MM-5" ? undefined : row
        )
      )
    ).toContain("MM-5 is not one of the options")
  })

  it("is nothing about a row nobody has written in", () => {
    expect(
      said(MATH_GROUPS, {
        ...samples[MATH_GROUPS],
        groups: [
          ...tableOf(samples[MATH_GROUPS], "groups"),
          { id: "CG-15", status: "WIP" },
        ],
      })
    ).not.toContain("Pick a calculation or say what it is based on.")
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("has all five screens and nine checks of 02C", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { registeredTools } = await import("@/lib/tools")
    const { workbookTools } = await import("@/server/workbook-tools")
    const { gateOf: inProduction } = await import("@/lib/gates")

    expect(
      registeredTools
        .filter(({ workbook }) => workbook === "02C")
        .map(({ id }) => id)
    ).toEqual([
      "02C-P5a.1-2",
      "02C-P5a.3-4",
      "02C-P5a.5",
      "02C-P5b.1-2",
      "02C-S02.3.3",
    ])
    expect(workbookTools["02C"]).toEqual([
      "02C-P5a.1-2",
      "02C-P5a.3-4",
      "02C-P5a.5",
      "02C-P5b.1-2",
      "02C-S02.3.3",
    ])
    expect(inProduction("02C").checks.map(({ id }) => id)).toEqual([
      "G-3.1",
      "G-3.2",
      "G-3.3",
      "G-3.4",
      "G-3.5",
      "G-3.6",
      "G-3.7",
      "G-3.8",
      "G-3.9",
    ])
    expect(inProduction("02C").releases.map(({ id }) => id)).toEqual([
      "REL-01",
      "REL-02",
      "REL-03",
      "REL-04",
    ])
  })
})
