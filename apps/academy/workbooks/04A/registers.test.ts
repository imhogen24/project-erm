import type { JsonObject } from "@imhogen/engine/db/schema"
import { tableProblems } from "@imhogen/engine/fields/own-rows"
import {
  withGivenIds,
  withoutLastNumbers,
} from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { gateOf } from "@/lib/gates"
import { limitedRowProblems, withLimitedRows } from "@/lib/limited-rows"
import { liveValues } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitsOfRoute,
  startingLimits,
  type LimitsNow,
} from "@/lib/project-limits"
import { PROBLEM_FILTER, STAKEHOLDER_CONTEXT } from "@/lib/tool-id"
import "@/lib/tools"
import { sampleContext, sampleProblems } from "@/scripts/db/seed-problem"

const limits: LimitsNow = {
  ...startingLimits,
  budget_cap: null,
  max_dry_mass: null,
  min_safety_factor: 2,
  min_believe_score: 0.8,
  min_problems: 3,
  min_stakeholders: 4,
  min_research_questions: 4,
  min_calibrated_instruments: 4,
}

const rowsOf = z.array(z.record(z.string(), z.json()))

// As they are saved, with the IDs the app gives.
const PROBLEMS = withGivenIds(PROBLEM_FILTER, undefined, sampleProblems)

const CONTEXT = withGivenIds(STAKEHOLDER_CONTEXT, undefined, sampleContext)

type Rows = z.output<typeof rowsOf>

const withRows = (
  payload: JsonObject,
  table: string,
  change: (rows: Rows) => Rows
): JsonObject => ({
  ...payload,
  [table]: change(rowsOf.parse(payload[table])),
})

const withCell = (
  payload: JsonObject,
  table: string,
  id: string,
  cell: JsonObject
) =>
  withRows(payload, table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...cell } : row))
  )

const without = (payload: JsonObject, table: string, id: string) =>
  withRows(payload, table, (rows) => rows.filter((row) => row.id !== id))

const onlyIds = (payload: JsonObject, ...tables: string[]) =>
  tables.reduce(
    (changed, table) =>
      withRows(changed, table, (rows) => rows.map(({ id }) => ({ id: id! }))),
    payload
  )

const run = (id: string, payload?: JsonObject, now = limits) => {
  const check = gateOf("04A").checks.find((each) => each.id === id)!

  return check.run({ records: { [check.screen]: payload }, limits: now })
}

const bias = (payload?: JsonObject, now?: LimitsNow) =>
  run("CHK-01", payload, now)

const scope = (payload?: JsonObject, now?: LimitsNow) =>
  run("CHK-02", payload, now)

describe("the counts under the tables", () => {
  it("of the sample are all of its rows", () => {
    expect(liveValues(PROBLEM_FILTER, PROBLEMS)).toEqual({
      settledProblems: "4 of 4",
      settledGaps: "4 of 4",
    })
    expect(liveValues(STAKEHOLDER_CONTEXT, CONTEXT)).toEqual({
      settledStakeholders: "5 of 5",
      settledBoundaries: "4 of 4",
    })
  })

  it.each([
    [
      "Bias Removed? of PRB-03 is No",
      withCell(PROBLEMS, "problems", "PRB-03", { biasRemoved: "No" }),
      { settledProblems: "3 of 4" },
    ],
    [
      "PRB-03 is Open",
      withCell(PROBLEMS, "problems", "PRB-03", { status: "Open" }),
      { settledProblems: "3 of 4" },
    ],
    [
      "PRB-03 has only spaces as its symptom",
      withCell(PROBLEMS, "problems", "PRB-03", { symptom: "  " }),
      { settledProblems: "3 of 4" },
    ],
    [
      "four problems have an ID and nothing else",
      onlyIds(PROBLEMS, "problems"),
      { settledProblems: "0 of 4" },
    ],
    [
      "an empty fifth problem is added",
      withRows(PROBLEMS, "problems", (rows) => [
        ...rows,
        { id: "PRB-05", biasRemoved: "No", status: "Open" },
      ]),
      { settledProblems: "4 of 5" },
    ],
    [
      "PRB-03 is removed",
      without(PROBLEMS, "problems", "PRB-03"),
      { settledProblems: "3 of 3", settledGaps: "3 of 4" },
    ],
    [
      "GAP-02 is Open",
      withCell(PROBLEMS, "gaps", "GAP-02", { status: "Open" }),
      { settledGaps: "3 of 4" },
    ],
    [
      "GAP-02 goes to a phase that is not offered",
      withCell(PROBLEMS, "gaps", "GAP-02", { targetPhases: "P2, P8" }),
      { settledGaps: "3 of 4" },
    ],
  ])("of P1.1 when %s", (_case, payload, expected) => {
    expect(liveValues(PROBLEM_FILTER, payload)).toMatchObject(expected)
  })

  it.each([
    [
      "STK-03 is Pending",
      withCell(CONTEXT, "stakeholders", "STK-03", { alignment: "Pending" }),
      { settledStakeholders: "4 of 5" },
    ],
    [
      "STK-03 was not consulted",
      withCell(CONTEXT, "stakeholders", "STK-03", { consulted: "No" }),
      { settledStakeholders: "4 of 5" },
    ],
    [
      "BND-02 is not locked",
      withCell(CONTEXT, "boundaries", "BND-02", { locked: "No" }),
      { settledBoundaries: "3 of 4" },
    ],
    [
      "BND-02 is Open",
      withCell(CONTEXT, "boundaries", "BND-02", { status: "Open" }),
      { settledBoundaries: "3 of 4" },
    ],
  ])("of P1.2 when %s", (_case, payload, expected) => {
    expect(liveValues(STAKEHOLDER_CONTEXT, payload)).toMatchObject(expected)
  })
})

describe("CHK-01 and CHK-02", () => {
  it("pass with the sample, and say what they found", () => {
    expect(bias(PROBLEMS)).toEqual({ found: "4 of 4 problems, 4 of 4 gaps" })
    expect(scope(CONTEXT)).toEqual({
      found: "5 of 5 stakeholders, 4 of 4 boundaries",
    })
  })

  it("name what is not settled, in both tables", () => {
    expect(
      bias(withCell(PROBLEMS, "problems", "PRB-03", { biasRemoved: "No" }))
        .problem
    ).toBe("Not settled yet: PRB-03.")
    expect(
      bias(
        withCell(
          withCell(PROBLEMS, "problems", "PRB-03", { status: "Open" }),
          "gaps",
          "GAP-03",
          { status: "Open" }
        )
      ).problem
    ).toBe("Not settled yet: PRB-03, GAP-03.")
    // Its picked problem is gone.
    expect(bias(without(PROBLEMS, "problems", "PRB-03")).problem).toBe(
      "Not settled yet: GAP-03."
    )
    expect(
      scope(withCell(CONTEXT, "boundaries", "BND-02", { status: "Open" }))
        .problem
    ).toBe("Not settled yet: BND-02.")
  })

  it("name five at most, then how many more", () => {
    const open = ["problems", "gaps"].reduce(
      (payload, table) =>
        withRows(payload, table, (rows) =>
          rows.map((row) => ({ ...row, status: "Open" }))
        ),
      PROBLEMS
    )

    expect(bias(open).problem).toBe(
      "Not settled yet: PRB-01, PRB-02, PRB-03, PRB-04, GAP-01 and 3 more."
    )
  })

  it("say first which table has too few finished rows", () => {
    const two = withRows(PROBLEMS, "problems", (rows) => rows.slice(0, 2))

    expect(bias(two).problem).toBe("Only 2 of 3 problems are complete.")
    expect(
      bias(withRows(PROBLEMS, "gaps", (rows) => rows.slice(0, 2))).problem
    ).toBe("Only 2 of 3 gaps are complete.")
    expect(
      scope(withRows(CONTEXT, "stakeholders", (rows) => rows.slice(0, 3)))
        .problem
    ).toBe("Only 3 of 4 stakeholders are complete.")
    expect(
      scope(withRows(CONTEXT, "boundaries", (rows) => rows.slice(0, 3))).problem
    ).toBe("Only 3 of 4 boundaries are complete.")
  })

  it("follow the project's limits", () => {
    expect(scope(CONTEXT, { ...limits, min_stakeholders: 6 }).problem).toBe(
      "Only 5 of 6 stakeholders are complete."
    )
    expect(bias(PROBLEMS, { ...limits, min_problems: 5 }).problem).toBe(
      "Only 4 of 5 problems are complete."
    )
    expect(
      gateOf("04A")
        .checks.slice(0, 2)
        .map(({ needed }) => needed({ ...limits, min_problems: 5 }))
    ).toEqual([
      "At least 5 problems, 3 gaps",
      "At least 4 stakeholders, 4 boundaries",
    ])
  })

  it("never pass on rows with IDs and nothing else, nor on a screen not started", () => {
    expect(bias(onlyIds(PROBLEMS, "problems", "gaps"))).toEqual({
      found: "0 of 4 problems, 0 of 4 gaps",
      problem: "Only 0 of 3 problems are complete.",
    })
    expect(scope(onlyIds(CONTEXT, "stakeholders", "boundaries"))).toEqual({
      found: "0 of 5 stakeholders, 0 of 4 boundaries",
      problem: "Only 0 of 4 stakeholders are complete.",
    })
    expect(bias().problem).toBe("Only 0 of 3 problems are complete.")
    expect(scope().problem).toBe("Only 0 of 4 stakeholders are complete.")
  })
})

describe("the two screens", () => {
  const errorsOf = (toolId: string, payload: JsonObject) => {
    // As the browser sends it, without the numbers only the server keeps.
    const checked = validateRecord(
      toolId,
      withoutLastNumbers(toolId, payload),
      { forSubmit: true }
    )

    return checked.ok ? [] : checked.errors
  }

  it("ask for every typed cell and for the drawing", () => {
    expect(errorsOf(PROBLEM_FILTER, PROBLEMS)).toEqual([])
    expect(errorsOf(STAKEHOLDER_CONTEXT, CONTEXT)).toMatchObject([
      { field: "contextDiagram" },
    ])

    for (const [toolId, payload, tables] of [
      [PROBLEM_FILTER, PROBLEMS, ["problems", "gaps"]],
      [STAKEHOLDER_CONTEXT, CONTEXT, ["stakeholders", "boundaries"]],
    ] as const) {
      for (const table of tables) {
        const wrong = errorsOf(toolId, onlyIds(payload, table)).filter(
          ({ field, row }) => field === table && row === 0
        )

        // Every column but the ID.
        expect(wrong, table).toHaveLength(7)
      }
    }
  })

  it("need at least 3 gaps and 4 boundaries", () => {
    expect(
      errorsOf(
        PROBLEM_FILTER,
        withRows(PROBLEMS, "gaps", (rows) => rows.slice(0, 2))
      )
    ).toEqual([{ field: "gaps", message: "Add at least 3 rows." }])
    expect(
      errorsOf(
        STAKEHOLDER_CONTEXT,
        withRows(CONTEXT, "boundaries", (rows) => rows.slice(0, 3))
      )
    ).toContainEqual({ field: "boundaries", message: "Add at least 4 rows." })
  })

  it("need as many problems and stakeholders as the limits say, on the page and on the server", () => {
    for (const [toolId, payload, field, now, least] of [
      [
        PROBLEM_FILTER,
        withRows(PROBLEMS, "problems", (rows) => rows.slice(0, 2)),
        "problems",
        limits,
        3,
      ],
      [
        STAKEHOLDER_CONTEXT,
        CONTEXT,
        "stakeholders",
        { ...limits, min_stakeholders: 6 },
        6,
      ],
    ] as const) {
      const tool = withLimitedRows(getTool(toolId)!, now)
      const short = { field, message: `Add at least ${least} rows.` }

      expect(tableProblems(tool.fields, payload)).toContainEqual(short)
      expect(limitedRowProblems(toolId, payload, now)).toEqual([short])
    }

    // A limit below what the tables start with is enough too.
    const one = withRows(PROBLEMS, "problems", (rows) => rows.slice(0, 1))

    expect(
      limitedRowProblems(PROBLEM_FILTER, one, { ...limits, min_problems: 1 })
    ).toEqual([])
    expect(
      errorsOf(PROBLEM_FILTER, one).filter(({ row }) => row === undefined)
    ).toEqual([])
  })

  it("say that a picked problem is gone", () => {
    expect(
      tableProblems(
        getTool(PROBLEM_FILTER)!.fields,
        without(PROBLEMS, "problems", "PRB-03")
      )
    ).toEqual([
      {
        field: "gaps",
        row: 2,
        column: "problems",
        message: "PRB-03 is not one of the options",
      },
    ])
  })

  it("offer P2 to P7 by name, and open on the least number of rows", () => {
    const tables = [PROBLEM_FILTER, STAKEHOLDER_CONTEXT].flatMap((toolId) =>
      getTool(toolId)!.fields.flatMap((field) =>
        field.type === "table" ? [field] : []
      )
    )

    expect(tables.map(({ startsWithRow }) => startsWithRow)).toEqual([
      3, 3, 4, 4,
    ])

    expect(
      tables[1]!.columns.find(({ key }) => key === "targetPhases")
    ).toMatchObject({
      options: ["P2", "P3", "P4", "P5", "P6", "P7"],
      optionNames: {
        P2: "P2 Field investigation",
        P3: "P3 Literature and earlier inventions",
        P4: "P4 Compare technologies",
        P5: "P5 Feasibility",
        P6: "P6 Experiments",
        P7: "P7 Proof of concept",
      },
    })
  })
})

describe("the gate RG-1", () => {
  it("has the four release rows and what each role signs for", () => {
    expect(gateOf("04A")).toMatchObject({
      releases: [
        {
          id: "REL-01",
          deliverable: "P1.1 Problem Register & Knowledge Gaps",
          owner: "PL / DE",
        },
        {
          id: "REL-02",
          deliverable: "P1.2 Stakeholder Map & Context Canvas",
          owner: "PL / DE",
        },
        {
          id: "REL-03",
          deliverable: "P1.3 Research Aim, Objectives & RQs",
          owner: "DE / AN",
        },
        {
          id: "REL-04",
          deliverable: "P1.4 Stakeholder Clarification Log",
          owner: "PL",
        },
      ],
      signsFor: {
        PL: "Completeness and clarifications",
        DE: "Bias removal, objectives and hypotheses",
        AN: "Testability and lab slots",
      },
    })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("is in production, with its four screens", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { gateOf: gateIn } = await import("@/lib/gates")
    const { registeredTools } = await import("@/lib/tools")
    const { workbookTools } = await import("@/server/workbook-tools")

    const screens = ["04A-P1.1", "04A-P1.2", "04A-P1.3", "04A-P1.4"]

    expect(gateIn("04A").checks.map(({ id }) => id)).toEqual([
      "CHK-01",
      "CHK-02",
      "CHK-03",
      "CHK-04",
    ])
    expect(gateIn("04A").releases).toHaveLength(4)
    expect(
      registeredTools
        .filter(({ workbook }) => workbook === "04A")
        .map(({ id }) => id)
    ).toEqual(screens)
    expect(workbookTools["04A"]).toEqual(screens)
  })
})

describe("the limits of research", () => {
  it("start with these three", () => {
    expect(
      limitsOfRoute("AC-RD")
        .slice(0, 3)
        .map(({ name, rule, startsOn }) => [name, rule, startsOn])
    ).toEqual([
      ["Minimum problems", "at_least", 3],
      ["Minimum stakeholders", "at_least", 4],
      ["Minimum research questions", "at_least", 4],
    ])
  })

  const typed = (limit: string, value: string) =>
    limitFieldsOf(limit).safeParse({ value, reason: "Agreed" })

  it.each(["min_problems", "min_stakeholders", "min_research_questions"])(
    "take a whole number from 1 to 50: %s",
    (limit) => {
      for (const value of ["1", " 6 ", "50"]) {
        expect(typed(limit, value).data?.value).toBe(Number(value))
      }

      for (const value of ["", "0", "51", "4.5", "-1", "four", "1e1"]) {
        expect(typed(limit, value).error?.issues[0]?.message, value).toBe(
          "Enter a whole number from 1 to 50."
        )
      }
    }
  )

  it("leave the others as they were", () => {
    expect(typed("budget_cap", "4200.5").data?.value).toBe(4200.5)
    expect(typed("budget_cap", "0").error?.issues[0]?.message).toBe(
      "Enter a number above 0."
    )
  })
})
