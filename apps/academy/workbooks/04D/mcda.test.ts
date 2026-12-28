import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  itemGridOf,
  itemGridWorkedOf,
  workedKeyOf,
} from "@imhogen/engine/fields/item-grid"
import { gridSourcesFrom } from "@imhogen/engine/records/item-grids"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { gateOf } from "@/lib/gates"
import { liveValues } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitsOfRoute,
  startingLimits,
} from "@/lib/project-limits"
import {
  CRITERIA_AND_WEIGHTS,
  NORMALIZED_MCDA,
  SENSITIVITY_AND_GAPS,
  TECH_REGISTRY,
} from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleCriteria, sampleRegistry } from "@/scripts/db/seed-benchmark"
import { sampleMcda, sampleSensitivity } from "@/scripts/db/seed-mcda"

type Phase = Record<string, JsonObject>

type Change = (phase: Phase) => Phase

const rowsOf = z.array(z.record(z.string(), z.json()))

// The four screens as they are saved, with the IDs the app gives.
const SAMPLE: Phase = Object.fromEntries(
  (
    [
      [CRITERIA_AND_WEIGHTS, sampleCriteria],
      [TECH_REGISTRY, sampleRegistry],
      [NORMALIZED_MCDA, sampleMcda],
      [SENSITIVITY_AND_GAPS, sampleSensitivity],
    ] as const
  ).map(([toolId, values]) => [toolId, withGivenIds(toolId, undefined, values)])
)

const screenOf = {
  criteria: CRITERIA_AND_WEIGHTS,
  alternatives: TECH_REGISTRY,
  tradeoffs: NORMALIZED_MCDA,
  scenarios: SENSITIVITY_AND_GAPS,
  gaps: SENSITIVITY_AND_GAPS,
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

const weights = (...held: number[]) =>
  rows("criteria", (all) =>
    all.map((row, index) => ({ ...row, weight: held[index]! }))
  )

const noValue =
  (option: string, criterion: string): Change =>
  (phase) => {
    const { cells } = itemGridOf(phase[TECH_REGISTRY]!.rawData)

    return {
      ...phase,
      [TECH_REGISTRY]: {
        ...phase[TECH_REGISTRY],
        // SAFETY: the grid of the sample is JSON.
        rawData: {
          own: {},
          cells: { ...cells, [option]: { ...cells[option], [criterion]: {} } },
        } as JsonObject,
      },
    }
  }

const CLOSE = weights(10, 10, 10, 52, 10, 8)

const LEFT_OUT = cell("alternatives", "ALT-04", { included: "No" })

const TOP = "Yes — Top Candidate"

const after = (...changes: Change[]) =>
  changes.reduce<Phase>((phase, change) => change(phase), SAMPLE)

const shift = (by: number) => ({ ...startingLimits, sensitivity_shift: by })

const shown = (toolId: string, phase: Phase, limits = startingLimits) =>
  liveValues(toolId, phase[toolId] ?? {}, { records: phase, limits })!

const mcda = (...changes: Change[]) => shown(NORMALIZED_MCDA, after(...changes))

const sensitivity = (limits = startingLimits, ...changes: Change[]) => {
  const values = shown(SENSITIVITY_AND_GAPS, after(...changes), limits)

  return { values, scenarios: rowsOf.parse(values.scenarios) }
}

const run = (id: string, phase: Phase, limits = startingLimits) =>
  gateOf("04D")
    .checks.find((each) => each.id === id)!
    .run({ records: phase, limits })

const problemOf = (id: string, ...changes: Change[]) =>
  run(id, after(...changes)).problem

// What the page says is wrong, with the lists it reads from the other screens.
async function messagesOn(
  toolId: string,
  phase: Phase,
  limits = startingLimits
) {
  const tool = getTool(toolId)!

  const fields = tool.fields.map((field) =>
    field.type === "table"
      ? {
          ...field,
          columns: field.columns.map((column) =>
            column.type === "select" && Array.isArray(column.optionsFrom)
              ? {
                  ...column,
                  options: column.optionsFrom.flatMap((source) =>
                    rowsOf
                      .catch([])
                      .parse(phase[source.tool!]?.[source.field])
                      .filter(
                        (row) =>
                          !source.onlyWhere ||
                          row[source.onlyWhere.column] === source.onlyWhere.is
                      )
                      .map(
                        (row) =>
                          `${String(row[source.column])}: ${String(row[source.describedBy])}`
                      )
                  ),
                }
              : column
          ),
        }
      : field
  )

  return typedProblems(
    toolId,
    phase[toolId]!,
    { fields: await gridSourcesFrom(fields, async (id) => phase[id] ?? {}) },
    { records: phase, limits }
  ).map(({ row, column, message }) => [row, column, message])
}

const gridOf = (values: JsonObject, key: string) =>
  itemGridWorkedOf(values[workedKeyOf({ key })])

describe("P4.3 Normalized MCDA & Chart", () => {
  it("shows the sample's scores, weights, totals and ranks", () => {
    const values = mcda()
    const { own, cells, foot } = gridOf(values, "scores")

    expect(own).toEqual({
      "CRT-01": { weight: "25.0%" },
      "CRT-02": { weight: "20.0%" },
      "CRT-03": { weight: "20.0%" },
      "CRT-04": { weight: "15.0%" },
      "CRT-05": { weight: "10.0%" },
      "CRT-06": { weight: "10.0%" },
    })
    expect(cells["ALT-01"]).toMatchObject({
      "CRT-01": { score: "3.34" },
      "CRT-02": { score: "1.00" },
    })
    expect(foot).toEqual({
      total: {
        own: { weight: "100.0%" },
        items: {
          "ALT-01": { score: "2.85" },
          "ALT-02": { score: "3.47" },
          "ALT-03": { score: "4.51" },
          "ALT-04": { score: "2.80" },
          "ALT-05": { score: "2.99" },
        },
      },
      rank: {
        items: {
          "ALT-01": { across: "4" },
          "ALT-02": { across: "2" },
          "ALT-03": { across: "1" },
          "ALT-04": { across: "5" },
          "ALT-05": { across: "3" },
        },
      },
    })
    expect(values.winner).toBe("ALT-03 Hybrid, 4.51")
    expect(values.scoreChart).toEqual([
      { option: "ALT-01 Diesel", score: 2.85 },
      { option: "ALT-02 Biomass", score: 3.47 },
      { option: "ALT-03 Hybrid", score: 4.51 },
      { option: "ALT-04 Solar", score: 2.8 },
      { option: "ALT-05 Electric", score: 2.99 },
    ])
  })

  it("shows '-' for an option that is left out, which has no bar", () => {
    const values = mcda(LEFT_OUT)
    const { cells, foot } = gridOf(values, "scores")

    expect(
      new Set(Object.values(cells["ALT-04"]!).map((c) => c.score))
    ).toEqual(new Set(["-"]))
    expect(foot.total!.items["ALT-04"]).toEqual({ score: "-" })
    expect(foot.rank!.items["ALT-04"]).toEqual({ across: "-" })
    expect(foot.total!.items["ALT-03"]).toEqual({ score: "4.72" })
    expect(z.array(z.json()).parse(values.scoreChart)).toHaveLength(4)
  })

  it("shows '-' in the whole row of a criterion with a value missing, and no chart", () => {
    const values = mcda(noValue("ALT-02", "CRT-03"))
    const { cells, foot } = gridOf(values, "scores")

    expect(Object.values(cells).map((held) => held["CRT-03"]!.score)).toEqual(
      Array.from({ length: 5 }, () => "-")
    )
    expect(cells["ALT-01"]!["CRT-01"]!.score).toBe("3.34")
    expect(foot.total!.items["ALT-01"]).toEqual({ score: "-" })
    expect(foot.rank!.items["ALT-01"]).toEqual({ across: "-" })
    expect(values.winner).toBe("-\nValues missing: ALT-02.")
    expect(values.scoreChart).toEqual([])
  })

  it("never takes a weight or a score from a person", () => {
    const send = (scores: JsonObject) =>
      validateRecord(
        NORMALIZED_MCDA,
        { ...sampleMcda, scores },
        { forSubmit: false }
      ).ok

    expect(send({ own: {}, cells: {} })).toBe(true)
    expect(send({ own: { "CRT-01": { weight: "90%" } }, cells: {} })).toBe(
      false
    )
    expect(
      send({ own: {}, cells: { "ALT-01": { "CRT-01": { score: "5" } } } })
    ).toBe(false)
  })

  it("takes each option once", async () => {
    const twice = "ALT-03 is already in another row."
    const change = cell("tradeoffs", "TRD-02", { alternative: "ALT-03" })

    expect(await messagesOn(NORMALIZED_MCDA, SAMPLE)).toEqual([])
    expect(await messagesOn(NORMALIZED_MCDA, after(change))).toEqual([
      [0, "alternative", twice],
      [1, "alternative", twice],
    ])
  })

  it("refuses an option that is no longer included, or that is gone", async () => {
    const refused = [[3, "alternative", "ALT-04 is not one of the options"]]

    expect(await messagesOn(NORMALIZED_MCDA, after(LEFT_OUT))).toEqual(refused)
    expect(
      await messagesOn(
        NORMALIZED_MCDA,
        after(without("alternatives", "ALT-04"))
      )
    ).toEqual(refused)
  })

  it("asks for four rows, and says nothing of one nobody has written in", async () => {
    expect(
      await messagesOn(NORMALIZED_MCDA, after(without("tradeoffs", "TRD-04")))
    ).toEqual([[undefined, undefined, "Add at least 4 rows."]])
    expect(
      await messagesOn(
        NORMALIZED_MCDA,
        after(
          added("tradeoffs", { id: "TRD-05" }),
          added("tradeoffs", { id: "TRD-06" })
        )
      )
    ).toEqual([])
  })
})

describe("P4.4 Sensitivity & Gaps", () => {
  it("shows the sample's scenarios", () => {
    const { values, scenarios } = sensitivity()

    expect(
      scenarios.map(({ id, tested, winner, same }) => [
        id,
        tested,
        winner,
        same,
      ])
    ).toEqual([
      ["SEN-01", "CRT-04 25.0%, CRT-02 10.0%", "ALT-03", "Yes"],
      ["SEN-02", "CRT-01 35.0%, CRT-05 0.0%", "ALT-03", "Yes"],
      ["SEN-03", "CRT-06 20.0%, CRT-02 10.0%", "ALT-03", "Yes"],
    ])
    expect(values).toMatchObject({
      baseWinner: "ALT-03 Hybrid",
      sameWinner: "3 of 3",
      robustness: "Robust winner",
      gapsRouted: "4 of 4",
    })

    const { own, cells } = gridOf(values, "scenarioScores")

    expect(own).toEqual({
      "ALT-01": { base: "2.85" },
      "ALT-02": { base: "3.47" },
      "ALT-03": { base: "4.51" },
      "ALT-04": { base: "2.80" },
      "ALT-05": { base: "2.99" },
    })
    expect(cells["SEN-01"]).toEqual({
      "ALT-01": { total: "2.97" },
      "ALT-02": { total: "3.49" },
      "ALT-03": { total: "4.37" },
      "ALT-04": { total: "2.80" },
      "ALT-05": { total: "2.93" },
    })
  })

  it("names another winner when the weights are close, and none with a smaller shift", () => {
    const { values, scenarios } = sensitivity(startingLimits, CLOSE)

    expect(scenarios[0]).toMatchObject({ winner: "ALT-04", same: "No" })
    expect(values).toMatchObject({
      baseWinner: "ALT-03 Hybrid",
      sameWinner: "2 of 3",
      robustness: "Sensitive to weights",
    })
    expect(gridOf(values, "scenarioScores").cells["SEN-01"]).toMatchObject({
      "ALT-03": { total: "3.79" },
      "ALT-04": { total: "3.88" },
    })
    expect(sensitivity(shift(2), CLOSE).values).toMatchObject({
      sameWinner: "3 of 3",
      robustness: "Robust winner",
    })
  })

  it("says No, and names no winner, where two totals are the same", () => {
    const pair: Change = (phase) => ({
      ...phase,
      [CRITERIA_AND_WEIGHTS]: {
        criteria: [
          ["CRT-01", 55],
          ["CRT-02", 45],
        ].map(([id, weight]) => ({
          id: id!,
          name: id!,
          direction: "Higher Better",
          weight: weight!,
        })),
      },
      [TECH_REGISTRY]: {
        alternatives: ["ALT-01", "ALT-02"].map((id) => ({
          id,
          shortName: id,
          included: "Yes",
        })),
        rawData: {
          own: {},
          cells: {
            "ALT-01": { "CRT-01": { value: 10 }, "CRT-02": { value: 0 } },
            "ALT-02": { "CRT-01": { value: 0 }, "CRT-02": { value: 10 } },
          },
        },
      },
      [SENSITIVITY_AND_GAPS]: {
        scenarios: [
          { id: "SEN-01", name: "Second", more: "CRT-02", less: "CRT-01" },
        ],
      },
    })

    expect(sensitivity(shift(5), pair).scenarios[0]).toMatchObject({
      tested: "CRT-02 50.0%, CRT-01 50.0%",
      winner: "-",
      same: "No",
    })
    expect(sensitivity(shift(10), pair).scenarios[0]).toMatchObject({
      winner: "ALT-02",
      same: "No",
    })
  })

  it("needs three rows to call a winner robust", () => {
    expect(
      sensitivity(startingLimits, without("scenarios", "SEN-03")).values
    ).toMatchObject({
      sameWinner: "2 of 2",
      robustness: "Sensitive to weights",
    })
  })

  it("says '-' without a base winner, and without a finished scenario", () => {
    const nothing = { sameWinner: "-", robustness: "-" }

    const { values, scenarios } = sensitivity(
      startingLimits,
      weights(25, 20, 20, 15, 10, 8)
    )

    expect(values).toMatchObject({ ...nothing, baseWinner: "-" })
    expect(scenarios.map(({ same }) => same)).toEqual(["-", "-", "-"])

    expect(
      sensitivity(
        startingLimits,
        rows("scenarios", (all) => all.map((row) => ({ ...row, name: "" })))
      ).values
    ).toMatchObject({ ...nothing, baseWinner: "ALT-03 Hybrid" })
  })

  it("shows '-' in a row that is unfinished or wrong", () => {
    for (const [change, tested] of [
      [{ name: " " }, "CRT-04 25.0%, CRT-02 10.0%"],
      [{ less: "" }, "-"],
      [{ less: "CRT-04" }, "-"],
      [{ less: "CRT-99" }, "-"],
    ] as const) {
      const { values, scenarios } = sensitivity(
        startingLimits,
        cell("scenarios", "SEN-01", change)
      )

      expect(scenarios[0]).toMatchObject({ tested, winner: "-", same: "-" })
      expect(
        gridOf(values, "scenarioScores").cells["SEN-01"]!["ALT-03"]
      ).toEqual({ total: "-" })
      expect(values.sameWinner).toBe("2 of 3")
    }
  })

  it.each<[string, number, Change[], [number, string, string][]]>([
    [
      "the same criterion on both sides",
      10,
      [cell("scenarios", "SEN-01", { less: "CRT-04" })],
      [[0, "less", "Pick another criterion than under More Weight On."]],
    ],
    [
      "a shift that is more than the weight",
      10,
      [weights(30, 20, 20, 15, 5, 10)],
      [[1, "less", "CRT-05 weighs 5.0%, so 10% cannot be taken off."]],
    ],
    [
      "a limit that is raised",
      15,
      [],
      [[1, "less", "CRT-05 weighs 10.0%, so 15% cannot be taken off."]],
    ],
    [
      "two scenarios with the same criteria",
      10,
      [cell("scenarios", "SEN-03", { more: "CRT-04" })],
      [[2, "less", "This is the same change as SEN-01."]],
    ],
    // Taking 10% from 10% leaves 0%.
    ["nothing in the sample", 10, [], []],
    [
      "nothing in the change the other way round",
      10,
      [cell("scenarios", "SEN-03", { more: "CRT-02", less: "CRT-04" })],
      [],
    ],
  ])("refuses %s", async (_, by, changes, messages) => {
    expect(
      await messagesOn(SENSITIVITY_AND_GAPS, after(...changes), shift(by))
    ).toEqual(messages)
  })

  it("asks for three scenarios and four gaps", async () => {
    expect(
      await messagesOn(
        SENSITIVITY_AND_GAPS,
        after(without("scenarios", "SEN-03"), without("gaps", "GAP-B04"))
      )
    ).toEqual([
      [undefined, undefined, "Add at least 3 rows."],
      [undefined, undefined, "Add at least 4 rows."],
    ])
  })

  it("keeps an option that is not included as the target of a gap", async () => {
    const target = cell("gaps", "GAP-B04", { targets: "ALT-04, ALT-05" })

    expect(
      await messagesOn(SENSITIVITY_AND_GAPS, after(LEFT_OUT, target))
    ).toEqual([])
    expect(
      await messagesOn(
        SENSITIVITY_AND_GAPS,
        after(without("alternatives", "ALT-04"), target)
      )
    ).toEqual([[3, "targets", "ALT-04 is not one of the options"]])
  })

  it.each([
    ["Open", "3 of 4"],
    ["Closed", "4 of 4"],
  ])("with a gap on %s counts %s", (status, count) => {
    expect(
      sensitivity(startingLimits, cell("gaps", "GAP-B04", { status })).values
        .gapsRouted
    ).toBe(count)
  })

  it("offers one of the phases P5 to P7, each by its name", () => {
    const gaps = getTool(SENSITIVITY_AND_GAPS)!.fields.find(
      ({ key }) => key === "gaps"
    )

    const phase =
      gaps?.type === "table"
        ? gaps.columns.find(({ key }) => key === "phase")
        : undefined

    expect(phase).toMatchObject({ options: ["P5", "P6", "P7"] })
    expect(phase).not.toHaveProperty("multiple", true)
    expect(phase).toHaveProperty(
      "optionNames.P6",
      expect.stringMatching(/^P6 \w/)
    )
  })
})

describe("the checks of RG-4 on the ranking", () => {
  it("pass with the sample", () => {
    expect(run("CHK-03", SAMPLE)).toEqual({ found: "ALT-03 wins with 4.51" })
    expect(run("CHK-04", SAMPLE)).toEqual({
      found: "Same winner in 3 of 3 scenarios",
    })
    expect(run("CHK-05", SAMPLE)).toEqual({ found: "4 of 4 gaps" })
  })

  it("say what they need, with the project's shift", () => {
    const needed = (id: string, limits = startingLimits) =>
      gateOf("04D")
        .checks.find((check) => check.id === id)!
        .needed(limits)

    expect(needed("CHK-03")).toBe(
      "One winner, the only one marked Yes — Top Candidate, and at least 4 trade-offs"
    )
    expect(needed("CHK-04")).toContain("with 10% of the weight moved")
    expect(needed("CHK-04", shift(2.5))).toContain("with 2.5% of the weight")
    expect(needed("CHK-05")).toBe("At least 4 gaps, each Routed or Closed")
  })

  it.each<[string, Change[]]>([
    ["The weights total 98.0%.", [weights(25, 20, 20, 15, 10, 8)]],
    ["Values missing: ALT-02.", [noValue("ALT-02", "CRT-03")]],
    [
      "Not complete yet: CRT-06.",
      [cell("criteria", "CRT-06", { direction: "" })],
    ],
    ["There are no criteria yet.", [rows("criteria", () => [])]],
    ["There are no options yet.", [rows("alternatives", () => [])]],
  ])("CHK-03 and CHK-04 say %s", (problem, changes) => {
    for (const id of ["CHK-03", "CHK-04"]) {
      expect(run(id, after(...changes))).toEqual({
        found: "No winner",
        problem,
      })
    }
  })

  it.each<[string, Change[]]>([
    [
      "Only 3 of 4 trade-offs are complete.",
      [cell("tradeoffs", "TRD-02", { limitation: "" })],
    ],
    [
      "Not complete yet: TRD-05.",
      [added("tradeoffs", { id: "TRD-05", alternative: "ALT-05" })],
    ],
    [
      "Mark ALT-03 as Yes — Top Candidate.",
      [cell("tradeoffs", "TRD-01", { feeds: "Rejected" })],
    ],
    [
      "Only the winner can be the top candidate. Change TRD-02.",
      [cell("tradeoffs", "TRD-02", { feeds: TOP })],
    ],
    [
      "Only the winner can be the top candidate. Change TRD-02 and TRD-04.",
      [
        cell("tradeoffs", "TRD-02", { feeds: TOP }),
        cell("tradeoffs", "TRD-04", { feeds: TOP }),
      ],
    ],
    // The first thing to do comes first.
    [
      "Mark ALT-03 as Yes — Top Candidate.",
      [
        cell("tradeoffs", "TRD-01", { feeds: "Rejected" }),
        cell("tradeoffs", "TRD-02", { feeds: TOP }),
      ],
    ],
    ["Only 3 of 4 trade-offs are complete.", [LEFT_OUT]],
  ])("CHK-03 says %s", (problem, changes) => {
    expect(problemOf("CHK-03", ...changes)).toBe(problem)
  })

  it.each<[string, Change[]]>([
    [
      "Only 2 of 3 scenarios are complete.",
      [cell("scenarios", "SEN-02", { name: "" })],
    ],
    [
      "Not complete yet: SEN-04.",
      [
        added("scenarios", {
          id: "SEN-04",
          name: "Again",
          more: "CRT-04",
          less: "CRT-02",
        }),
      ],
    ],
    ["The winner changes: SEN-01.", [CLOSE]],
  ])("CHK-04 says %s", (problem, changes) => {
    expect(problemOf("CHK-04", ...changes)).toBe(problem)
  })

  it("CHK-04 follows the shift of the project", () => {
    expect(run("CHK-04", after(CLOSE), shift(2)).problem).toBeUndefined()
    expect(run("CHK-04", SAMPLE, shift(15)).problem).toBe(
      "Only 2 of 3 scenarios are complete."
    )
  })

  it.each<[string, Change[]]>([
    [
      "Only 3 of 4 gaps are complete.",
      [cell("gaps", "GAP-B04", { action: "" })],
    ],
    [
      "Not settled yet: GAP-B04.",
      [cell("gaps", "GAP-B04", { status: "Open" })],
    ],
  ])("CHK-05 says %s", (problem, changes) => {
    expect(problemOf("CHK-05", ...changes)).toBe(problem)
  })

  it("fail with nothing filled in", () => {
    expect(run("CHK-03", {}).problem).toBe("There are no criteria yet.")
    expect(run("CHK-04", {}).problem).toBe("There are no criteria yet.")
    expect(run("CHK-05", {}).problem).toBe("Only 0 of 4 gaps are complete.")
  })
})

describe("Sensitivity shift", () => {
  it("starts on 10% and goes from 1 to 25", () => {
    expect(
      limitsOfRoute("AC-RD").find(({ key }) => key === "sensitivity_shift")
    ).toMatchObject({
      name: "Sensitivity shift",
      unit: "%",
      rule: "at_least",
      startsOn: 10,
    })

    for (const [value, isTaken] of [
      ["1", true],
      ["25", true],
      ["0.5", false],
      ["26", false],
    ] as const) {
      expect(
        limitFieldsOf("sensitivity_shift").safeParse({
          value,
          reason: "Agreed in class.",
        }).success
      ).toBe(isTaken)
    }
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("has the four screens, the five checks and the four release rows", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { gateOf: gateIn } = await import("@/lib/gates")
    const { registeredTools } = await import("@/lib/tools")
    const { workbookTools } = await import("@/server/workbook-tools")

    const screens = ["04D-P4.1", "04D-P4.2", "04D-P4.3", "04D-P4.4"]

    expect(
      registeredTools.flatMap(({ id, workbook }) =>
        workbook === "04D" ? [id] : []
      )
    ).toEqual(screens)
    expect(workbookTools["04D"]).toEqual(screens)
    expect(gateIn("04D").checks.map(({ id }) => id)).toEqual([
      "CHK-01",
      "CHK-02",
      "CHK-03",
      "CHK-04",
      "CHK-05",
    ])
    expect(gateIn("04D").releases.map(({ id, owner }) => [id, owner])).toEqual([
      ["REL-01", "DE"],
      ["REL-02", "DE"],
      ["REL-03", "AN"],
      ["REL-04", "AN"],
    ])
  })
})
