import type { JsonObject } from "@imhogen/engine/db/schema"
import { itemGridOf, itemGridProblems } from "@imhogen/engine/fields/item-grid"
import { gridSourcesFrom } from "@imhogen/engine/records/item-grids"
import {
  withGivenIds,
  withoutLastNumbers,
} from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { gateOf } from "@/lib/gates"
import { limitedRowProblems, withLimitedRows } from "@/lib/limited-rows"
import { liveValues, problemsIn } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitsOfRoute,
  startingLimits,
} from "@/lib/project-limits"
import { CRITERIA_AND_WEIGHTS, TECH_REGISTRY } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleCriteria, sampleRegistry } from "@/scripts/db/seed-benchmark"

const rowsOf = z.array(z.record(z.string(), z.json()))

type Phase = Record<string, JsonObject>

// The two screens as they are saved, with the IDs the app gives.
const SAMPLE = {
  [CRITERIA_AND_WEIGHTS]: withGivenIds(
    CRITERIA_AND_WEIGHTS,
    undefined,
    sampleCriteria
  ),
  [TECH_REGISTRY]: withGivenIds(TECH_REGISTRY, undefined, sampleRegistry),
} satisfies Phase

const screenOf = {
  boundaries: CRITERIA_AND_WEIGHTS,
  criteria: CRITERIA_AND_WEIGHTS,
  alternatives: TECH_REGISTRY,
} as const

type Table = keyof typeof screenOf

type Change = (phase: Phase) => Phase

const withRows =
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
  withRows(table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...change } : row))
  )

const without = (table: Table, ...ids: string[]) =>
  withRows(table, (rows) => rows.filter(({ id }) => !ids.includes(String(id))))

const added = (table: Table, row: JsonObject) =>
  withRows(table, (rows) => [...rows, row])

// One value of the grid, or none.
const value =
  (option: string, criterion: string, held?: number): Change =>
  (phase) => {
    const grid = itemGridOf(phase[TECH_REGISTRY]!.rawData)

    return {
      ...phase,
      [TECH_REGISTRY]: {
        ...phase[TECH_REGISTRY],
        rawData: {
          own: {},
          cells: z.record(z.string(), z.json()).parse({
            ...grid.cells,
            [option]: {
              ...grid.cells[option],
              [criterion]: held === undefined ? {} : { value: held },
            },
          }),
        },
      },
    }
  }

const after = (...changes: Change[]) =>
  changes.reduce<Phase>((phase, change) => change(phase), SAMPLE)

const shown = (toolId: string, phase: Phase) =>
  liveValues(toolId, phase[toolId]!, {
    records: phase,
    limits: startingLimits,
  })!

const criteriaOf = (...changes: Change[]) =>
  shown(CRITERIA_AND_WEIGHTS, after(...changes))

const registryOf = (...changes: Change[]) =>
  shown(TECH_REGISTRY, after(...changes))

const run = (id: string, phase: Phase, limits = startingLimits) =>
  gateOf("04D")
    .checks.find((each) => each.id === id)!
    .run({ records: phase, limits })

const problemOf = (id: string, ...changes: Change[]) =>
  run(id, after(...changes)).problem

const messagesOn = (toolId: string, phase: Phase, tool = getTool(toolId)!) =>
  typedProblems(toolId, phase[toolId]!, tool, {
    records: phase,
    limits: startingLimits,
  }).map(({ row, column, message }) => [row, column, message])

// The registry with the criteria of its phase down the side, as the page gets it.
const registryWith = async (phase: Phase): Promise<ToolDefinition> => {
  const tool = getTool(TECH_REGISTRY)!

  return {
    ...tool,
    fields: await gridSourcesFrom(tool.fields, async (id) => phase[id] ?? {}),
  }
}

describe("P4.1 Criteria & Weights", () => {
  it("counts the sample as the sheet does", () => {
    expect(criteriaOf()).toEqual({
      boundariesLocked: "4 of 4",
      criteriaApproved: "6 of 6",
      totalWeight: "100.0%",
    })
  })

  it.each([
    [{ status: "Draft" }],
    [{ normalized: "No" }],
    [{ basis: " " }],
    [{ owner: "" }],
  ])("does not count a boundary with %j as locked", (change) => {
    expect(criteriaOf(cell("boundaries", "BND-02", change))).toMatchObject({
      boundariesLocked: "3 of 4",
    })
  })

  it.each([
    [{ approved: "No" }],
    [{ direction: "" }],
    [{ weight: 0 }],
    [{ weight: null }],
    [{ weight: 101 }],
  ])("does not count a criterion with %j as approved", (change) => {
    expect(criteriaOf(cell("criteria", "CRT-06", change))).toMatchObject({
      criteriaApproved: "5 of 6",
    })
  })

  it("counts the real rows, one with only an ID among them", () => {
    expect(
      criteriaOf(
        added("boundaries", { id: "BND-05" }),
        without("criteria", "CRT-06")
      )
    ).toMatchObject({ boundariesLocked: "4 of 5", criteriaApproved: "5 of 5" })
  })

  it.each([
    [8, "98.0%"],
    [9.96, "99.96%"],
    [12, "102.0%"],
  ])("with %d as the last weight totals %s", (weight, total) => {
    const change = cell("criteria", "CRT-06", { weight })
    const message = `The weights total ${total}. They must total 100%.`

    expect(criteriaOf(change).totalWeight).toBe(total)
    expect(messagesOn(CRITERIA_AND_WEIGHTS, after(change))).toEqual([
      [undefined, undefined, message],
    ])
    expect(problemOf("CHK-01", change)).toBe(message)
  })

  it("takes weights whose sum is not exact in binary", () => {
    const weights = [33.3, 33.3, 33.4 - 0.3, 0.1, 0.1, 0.1]

    const change = withRows("criteria", (rows) =>
      rows.map((row, index) => ({ ...row, weight: weights[index]! }))
    )

    expect(criteriaOf(change).totalWeight).toBe("100.0%")
    expect(problemOf("CHK-01", change)).toBeUndefined()
  })

  it("says a weight of 0 is wrong, and judges the total only once all are typed", () => {
    const zero = "The weight must be more than 0."

    expect(
      messagesOn(
        CRITERIA_AND_WEIGHTS,
        after(cell("criteria", "CRT-06", { weight: 0 }))
      )
    ).toEqual([
      [5, "weight", zero],
      [undefined, undefined, "The weights total 90.0%. They must total 100%."],
    ])
    expect(
      messagesOn(
        CRITERIA_AND_WEIGHTS,
        after(cell("criteria", "CRT-06", { weight: null }))
      )
    ).toEqual([])
  })

  it("names both rows with the same criterion name", () => {
    expect(
      messagesOn(
        CRITERIA_AND_WEIGHTS,
        after(
          cell("criteria", "CRT-02", {
            name: " specific thermal energy consumption ",
          })
        )
      )
    ).toEqual([
      [0, "name", expect.stringContaining("the same Criterion Name as")],
      [1, "name", expect.stringContaining("the same Criterion Name as")],
    ])
  })

  it("says nothing on a new screen, and nothing about a row nobody has written in", () => {
    const empty = {
      boundaries: Array.from({ length: 4 }, () => ({
        normalized: "No",
        status: "Draft",
      })),
      criteria: [{ approved: "No" }, { approved: "No" }],
    }

    expect(
      messagesOn(CRITERIA_AND_WEIGHTS, { [CRITERIA_AND_WEIGHTS]: empty })
    ).toEqual([])
  })
})

describe("P4.2 Tech & Market Registry", () => {
  const COUNTS = {
    optionsIncluded: "5 of 5",
    measuredOptions: "4 of 5",
    highCredibility: "3 of 5",
    averageTrl: "8.0",
    valuesFilled: "30 of 30",
  }

  it("counts the sample as the sheet does", () => {
    expect(registryOf()).toEqual(COUNTS)
  })

  it("counts only the included options, and still asks for the values of the others", () => {
    expect(
      registryOf(cell("alternatives", "ALT-05", { included: "No" }))
    ).toEqual({
      optionsIncluded: "4 of 5",
      measuredOptions: "4 of 4",
      highCredibility: "3 of 4",
      averageTrl: "7.8",
      valuesFilled: "30 of 30",
    })
  })

  it("has no average with nothing included", () => {
    const change = withRows("alternatives", (rows) =>
      rows.map((row) => ({ ...row, included: "No" }))
    )

    expect(registryOf(change)).toMatchObject({
      optionsIncluded: "0 of 5",
      measuredOptions: "0 of 0",
      highCredibility: "0 of 0",
      averageTrl: "-",
    })
  })

  it.each([
    ["a value is empty", value("ALT-02", "CRT-03"), "29 of 30"],
    ["a value is 0", value("ALT-01", "CRT-02", 0), "30 of 30"],
    ["an option is removed", without("alternatives", "ALT-05"), "24 of 24"],
    ["a criterion is removed", without("criteria", "CRT-03"), "25 of 25"],
    ["an option is new", added("alternatives", { id: "ALT-06" }), "30 of 36"],
    ["a criterion is new", added("criteria", { id: "CRT-07" }), "30 of 35"],
    ["a row has no ID yet", added("alternatives", {}), "30 of 30"],
  ])("when %s has the values filled in", (_, change, filled) => {
    expect(registryOf(change).valuesFilled).toBe(filled)
  })

  it("moves no value of another option when one is removed", () => {
    const saved = withGivenIds(
      TECH_REGISTRY,
      SAMPLE[TECH_REGISTRY],
      after(without("alternatives", "ALT-02"))[TECH_REGISTRY]!
    )

    const { "ALT-02": removed, ...others } = itemGridOf(
      SAMPLE[TECH_REGISTRY]!.rawData
    ).cells

    expect(removed).toBeDefined()
    expect(itemGridOf(saved.rawData).cells).toEqual(others)
  })

  it.each([10, 6.5, 0, -1])("refuses %d as a TRL", (trl) => {
    const change = cell("alternatives", "ALT-01", { trl })

    expect(messagesOn(TECH_REGISTRY, after(change)).slice(-1)).toEqual([
      [0, "trl", "Enter a whole number from 1 to 9."],
    ])
    expect(registryOf(change).optionsIncluded).toBe("4 of 5")
    expect(problemOf("CHK-02", change)).toBe("Not complete yet: ALT-01.")
  })

  it.each([25, 1899, 2101, 2024.5])("refuses %d as a Data Year", (dataYear) => {
    const change = cell("alternatives", "ALT-01", { dataYear })

    expect(messagesOn(TECH_REGISTRY, after(change)).slice(-1)).toEqual([
      [0, "dataYear", "Enter a year, such as 2025."],
    ])
    expect(problemOf("CHK-02", change)).toBe("Not complete yet: ALT-01.")
  })

  it.each([
    { trl: 1, dataYear: 1900 },
    { trl: 9, dataYear: 2100 },
  ])("takes %j", (change) => {
    expect(
      problemsIn(
        TECH_REGISTRY,
        after(cell("alternatives", "ALT-01", change))[TECH_REGISTRY]!
      )
    ).toEqual([])
  })

  it("names both options with the same short name", async () => {
    const phase = after(cell("alternatives", "ALT-02", { shortName: "diesel" }))

    expect(messagesOn(TECH_REGISTRY, phase, await registryWith(phase))).toEqual(
      [
        [0, "shortName", expect.stringContaining("the same Short Name as")],
        [1, "shortName", expect.stringContaining("the same Short Name as")],
      ]
    )
  })

  it("has the criteria down the side with their texts, and says what an option misses", async () => {
    const phase = after(value("ALT-02", "CRT-03"))
    const tool = await registryWith(phase)
    const grid = tool.fields.find(({ key }) => key === "rawData")

    if (grid?.type !== "itemGrid") {
      throw new Error("There is no grid")
    }

    expect(grid.sources?.rows[0]).toMatchObject({
      id: "CRT-01",
      texts: {
        id: "CRT-01",
        unit: "MJ/kg H2O evap",
        direction: "Lower Better",
        name: "Specific Thermal Energy Consumption",
      },
    })
    expect(itemGridProblems(grid, phase[TECH_REGISTRY]!)).toEqual([
      {
        field: "rawData",
        column: "ALT-02",
        message: "ALT-02: score criterion 3.",
      },
    ])
  })

  it.each([
    [-1, false],
    [0, true],
    [1_000_000_000, true],
    [1_000_000_001, false],
    [0.1234, true],
    [0.12345, false],
  ])("keeps %d as a value: %s", (held, isTaken) => {
    const phase = after(value("ALT-01", "CRT-01", held))

    expect(
      validateRecord(
        TECH_REGISTRY,
        withoutLastNumbers(TECH_REGISTRY, phase[TECH_REGISTRY]!),
        { forSubmit: true }
      ).ok
    ).toBe(isTaken)
  })
})

describe("the checks of RG-4", () => {
  it("pass with the sample", () => {
    expect(run("CHK-01", SAMPLE)).toEqual({
      found: "4 of 4 boundaries, 6 of 6 criteria, weights 100.0%",
    })
    expect(run("CHK-02", SAMPLE)).toEqual({
      found: "5 of 5 options included, 30 of 30 values",
    })
  })

  it("say what they need", () => {
    const limits = {
      ...startingLimits,
      min_benchmark_options: 6,
      min_benchmark_criteria: 7,
    }

    expect(
      gateOf("04D").checks.map((check) => [
        check.needed(startingLimits),
        check.needed(limits),
      ])
    ).toEqual([
      [
        "At least 4 boundaries, 6 criteria, weights 100%",
        "At least 4 boundaries, 7 criteria, weights 100%",
      ],
      [
        "At least 4 options included, every value filled in",
        "At least 6 options included, every value filled in",
      ],
    ])
  })

  it("CHK-01 says the first thing to do", () => {
    const lighter = cell("criteria", "CRT-06", { weight: 8 })
    const unapproved = cell("criteria", "CRT-06", { approved: "No" })

    expect(problemOf("CHK-01", without("boundaries", "BND-04"), lighter)).toBe(
      "Only 3 of 4 boundaries are complete."
    )
    expect(problemOf("CHK-01", cell("criteria", "CRT-06", { unit: "" }))).toBe(
      "Only 5 of 6 criteria are complete."
    )
    expect(problemOf("CHK-01", lighter, unapproved)).toBe(
      "Not settled yet: CRT-06."
    )
    expect(
      problemOf("CHK-01", cell("boundaries", "BND-02", { status: "Draft" }))
    ).toBe("Not settled yet: BND-02.")
    expect(problemOf("CHK-01", lighter)).toBe(
      "The weights total 98.0%. They must total 100%."
    )
  })

  it("CHK-02 says the first thing to do", () => {
    const missing = value("ALT-02", "CRT-03")
    const unfinished = cell("alternatives", "ALT-04", { origin: "" })

    const left = ["ALT-04", "ALT-05"].map((id) =>
      cell("alternatives", id, { included: "No" })
    )

    expect(problemOf("CHK-02", unfinished, missing)).toBe(
      "Not complete yet: ALT-04."
    )
    expect(problemOf("CHK-02", ...left, missing)).toBe(
      "Only 3 of 4 options are included."
    )
    expect(run("CHK-02", after(missing))).toEqual({
      found: "5 of 5 options included, 29 of 30 values",
      problem: "Values missing: ALT-02.",
    })
    expect(problemOf("CHK-02", value("ALT-01", "CRT-02", 0))).toBeUndefined()
  })

  it("CHK-02 asks for the values of an option that is left out", () => {
    expect(
      problemOf(
        "CHK-02",
        cell("alternatives", "ALT-05", { included: "No" }),
        value("ALT-05", "CRT-01")
      )
    ).toBe("Values missing: ALT-05.")
  })

  it("fail with nothing filled in, and without criteria", () => {
    expect(run("CHK-01", {}).problem).toBe(
      "Only 0 of 4 boundaries are complete."
    )
    expect(run("CHK-02", {}).problem).toBe("Only 0 of 4 options are included.")
    expect(
      run("CHK-02", { [TECH_REGISTRY]: SAMPLE[TECH_REGISTRY]! }).problem
    ).toBe("There are no criteria yet.")
  })

  it("have their release rows and what each role signs for", () => {
    const { releases, signsFor } = gateOf("04D")

    expect(releases).toEqual([
      {
        id: "REL-01",
        deliverable: "P4.1 Decision Boundaries & 100% MCDA Weights",
        owner: "DE",
      },
      {
        id: "REL-02",
        deliverable: "P4.2 Normalized Tech & Market Registry",
        owner: "DE",
      },
    ])
    expect(signsFor).toEqual({
      DE: "Boundaries, criteria and tech registry",
      AN: "Normalized MCDA and sensitivity",
      PL: "Gap routing and release list",
    })
  })
})

describe("the two limits", () => {
  it.each([
    ["min_benchmark_options", "Minimum options", 4, 4, 20],
    ["min_benchmark_criteria", "Minimum criteria", 6, 3, 30],
  ] as const)("%s starts and ends as said", (key, name, startsOn, from, to) => {
    const limit = limitsOfRoute("AC-RD").find((each) => each.key === key)!

    expect(limit).toMatchObject({
      name,
      rule: "at_least",
      startsOn,
      range: { from, to },
      isWhole: true,
    })

    for (const [typed, isTaken] of [
      [from, true],
      [to, true],
      [from - 1, false],
      [to + 1, false],
      [from + 0.5, false],
    ] as const) {
      expect(
        limitFieldsOf(key).safeParse({
          value: String(typed),
          reason: "Agreed in class.",
        }).success
      ).toBe(isTaken)
    }
  })

  it("are the least number of rows of their tables and of the checks", () => {
    const limits = {
      ...startingLimits,
      min_benchmark_options: 6,
      min_benchmark_criteria: 7,
    }

    for (const [toolId, field, least] of [
      [TECH_REGISTRY, "alternatives", 6],
      [CRITERIA_AND_WEIGHTS, "criteria", 7],
    ] as const) {
      expect(limitedRowProblems(toolId, SAMPLE[toolId]!, limits)).toEqual([
        { field, message: `Add at least ${least} rows.` },
      ])
      expect(
        limitedRowProblems(toolId, SAMPLE[toolId]!, startingLimits)
      ).toEqual([])
      expect(
        withLimitedRows(getTool(toolId)!, limits).fields.find(
          ({ key }) => key === field
        )
      ).toMatchObject({ leastRows: least })
    }

    expect(run("CHK-01", SAMPLE, limits).problem).toBe(
      "Only 6 of 7 criteria are complete."
    )
    expect(run("CHK-02", SAMPLE, limits).problem).toBe(
      "Only 5 of 6 options are included."
    )
  })
})

describe("until P4.3 and P4.4 are built", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it.each([
    ["production", [], []],
    ["development", ["04D-P4.1", "04D-P4.2"], ["CHK-01", "CHK-02"]],
  ] as const)(
    "%s has the screens %j and the checks %j",
    async (environment, screens, checks) => {
      vi.resetModules()
      vi.stubEnv("NODE_ENV", environment)

      const { gateOf: gateIn } = await import("@/lib/gates")
      const { registeredTools } = await import("@/lib/tools")
      const { workbookTools } = await import("@/server/workbook-tools")

      expect(
        registeredTools.flatMap(({ id, workbook }) =>
          workbook === "04D" ? [id] : []
        )
      ).toEqual(screens)
      expect(workbookTools["04D"] ?? []).toEqual(screens)
      expect(gateIn("04D").checks.map(({ id }) => id)).toEqual(checks)
      expect(gateIn("04D").releases).toHaveLength(checks.length)
    }
  )
})
