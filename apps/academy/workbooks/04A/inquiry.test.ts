import type { JsonObject } from "@imhogen/engine/db/schema"
import { tableProblems } from "@imhogen/engine/fields/own-rows"
import {
  withGivenIds,
  withoutLastNumbers,
} from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import { gateOf } from "@/lib/gates"
import { limitedRowProblems, withLimitedRows } from "@/lib/limited-rows"
import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleClarifications, sampleInquiry } from "@/scripts/db/seed-inquiry"
import { sampleContext, sampleProblems } from "@/scripts/db/seed-problem"

const rowsOf = z.array(z.record(z.string(), z.json()))

type Rows = z.output<typeof rowsOf>

type Phase = Record<string, JsonObject>

// The four screens as they are saved, with the IDs the app gives.
const SAMPLE: Phase = Object.fromEntries(
  (
    [
      [PROBLEM_FILTER, sampleProblems],
      [STAKEHOLDER_CONTEXT, sampleContext],
      [RESEARCH_AIMS, sampleInquiry],
      [RESEARCH_BRIEF, sampleClarifications],
    ] as const
  ).map(([toolId, values]) => [toolId, withGivenIds(toolId, undefined, values)])
)

const withRows = (
  phase: Phase,
  toolId: string,
  table: string,
  change: (rows: Rows) => Rows
) => ({
  ...phase,
  [toolId]: {
    ...phase[toolId],
    [table]: change(rowsOf.parse(phase[toolId]![table])),
  },
})

const withCell = (
  toolId: string,
  table: string,
  id: string,
  cell: JsonObject,
  phase = SAMPLE
) =>
  withRows(phase, toolId, table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...cell } : row))
  )

const without = (toolId: string, table: string, id: string) =>
  withRows(SAMPLE, toolId, table, (rows) => rows.filter((row) => row.id !== id))

const shown = (toolId: string, phase = SAMPLE, limits = startingLimits) =>
  liveValues(toolId, phase[toolId] ?? {}, { records: phase, limits })!

const run = (id: string, phase: Phase = SAMPLE, limits = startingLimits) =>
  gateOf("04A")
    .checks.find((check) => check.id === id)!
    .run({ records: phase, limits })

const cellOf = (phase: Phase, table: string, id: string, column: string) =>
  rowsOf
    .parse(shown(RESEARCH_AIMS, phase)[table])
    .find((row) => row.id === id)?.[column]

const noProblem = withCell(RESEARCH_AIMS, "objectives", "OBJ-04", {
  problems: "",
})

const problemGone = without(PROBLEM_FILTER, "problems", "PRB-03")

const clarificationOpen = withCell(RESEARCH_BRIEF, "clarifications", "CLR-02", {
  status: "Open",
})

describe("the traces and the counts", () => {
  it("of the sample are all there", () => {
    expect(shown(RESEARCH_AIMS)).toMatchObject({
      settledObjectives: "4 of 4",
      settledQuestions: "5 of 5",
    })
    expect(shown(RESEARCH_BRIEF)).toMatchObject({
      settledClarifications: "3 of 3",
    })
    expect(cellOf(SAMPLE, "objectives", "OBJ-01", "traceable")).toBe("Yes")
    expect(cellOf(SAMPLE, "questions", "RQ-05", "tracesTo")).toBe("PRB-02")
  })

  it("name each problem once, in the order of the IDs", () => {
    const linked = (objectives: string, phase = SAMPLE) =>
      cellOf(
        withCell(RESEARCH_AIMS, "questions", "RQ-05", { objectives }, phase),
        "questions",
        "RQ-05",
        "tracesTo"
      )

    expect(linked("OBJ-02, OBJ-01")).toBe("PRB-01, PRB-02")
    expect(
      linked(
        "OBJ-02, OBJ-01",
        withCell(RESEARCH_AIMS, "objectives", "OBJ-02", {
          problems: "PRB-02, PRB-01",
        })
      )
    ).toBe("PRB-01, PRB-02")
    // An objective that was removed leads nowhere.
    expect(linked("OBJ-09")).toBe("-")
    expect(linked("")).toBe("-")
  })

  it("put PRB-100 after PRB-99", () => {
    const many = withRows(SAMPLE, PROBLEM_FILTER, "problems", (rows) => [
      { ...rows[0]!, id: "PRB-100" },
      { ...rows[0]!, id: "PRB-99" },
    ])

    expect(
      cellOf(
        withCell(
          RESEARCH_AIMS,
          "objectives",
          "OBJ-01",
          { problems: "PRB-100, PRB-99" },
          many
        ),
        "questions",
        "RQ-01",
        "tracesTo"
      )
    ).toBe("PRB-99, PRB-100")
  })

  it.each([
    ["the Linked Problem of OBJ-04 is emptied", noProblem, "OBJ-04", "RQ-04"],
    ["PRB-03 is removed on P1.1", problemGone, "OBJ-03", "RQ-03"],
  ])("when %s", (_case, phase, objective, question) => {
    expect(cellOf(phase, "objectives", objective, "traceable")).toBe("No")
    expect(cellOf(phase, "questions", question, "tracesTo")).toBe("-")
    expect(shown(RESEARCH_AIMS, phase)).toMatchObject({
      settledObjectives: "3 of 4",
      settledQuestions: "4 of 5",
    })
  })

  it("say No when one of two problems is gone, and still trace to the other", () => {
    const phase = withCell(
      RESEARCH_AIMS,
      "objectives",
      "OBJ-03",
      { problems: "PRB-03, PRB-04" },
      problemGone
    )

    expect(cellOf(phase, "objectives", "OBJ-03", "traceable")).toBe("No")
    expect(cellOf(phase, "questions", "RQ-03", "tracesTo")).toBe("PRB-04")
  })

  it.each<[string, Phase, JsonObject]>([
    [
      "OBJ-02 is on Draft",
      withCell(RESEARCH_AIMS, "objectives", "OBJ-02", { status: "Draft" }),
      { settledObjectives: "3 of 4", settledQuestions: "5 of 5" },
    ],
    [
      "the Dependent Variable of RQ-01 is emptied",
      withCell(RESEARCH_AIMS, "questions", "RQ-01", { dependent: "" }),
      { settledObjectives: "4 of 4", settledQuestions: "4 of 5" },
    ],
    [
      "RQ-01 is not answerable",
      withCell(RESEARCH_AIMS, "questions", "RQ-01", { answerable: "No" }),
      { settledQuestions: "4 of 5" },
    ],
    [
      "RQ-01 is on Draft",
      withCell(RESEARCH_AIMS, "questions", "RQ-01", { status: "Draft" }),
      { settledQuestions: "4 of 5" },
    ],
    [
      "RQ-01 goes to P8",
      withCell(RESEARCH_AIMS, "questions", "RQ-01", { downstream: "P8" }),
      { settledQuestions: "4 of 5" },
    ],
  ])("of P1.3 when %s", (_case, phase, expected) => {
    expect(shown(RESEARCH_AIMS, phase)).toMatchObject(expected)
  })

  it.each<[string, Phase]>([
    ["is Open", clarificationOpen],
    [
      "has a date in the future",
      withCell(RESEARCH_BRIEF, "clarifications", "CLR-02", {
        date: "2999-01-01",
      }),
    ],
    [
      "has a day that does not exist",
      withCell(RESEARCH_BRIEF, "clarifications", "CLR-02", {
        date: "2026-02-30",
      }),
    ],
    [
      "names a stakeholder that was removed",
      without(STAKEHOLDER_CONTEXT, "stakeholders", "STK-01"),
    ],
    [
      "says No change needed beside a place",
      withCell(RESEARCH_BRIEF, "clarifications", "CLR-02", {
        updatedIn: "P1.3, No change needed",
      }),
    ],
  ])("of P1.4 when CLR-02 %s", (_case, phase) => {
    expect(shown(RESEARCH_BRIEF, phase)).toMatchObject({
      settledClarifications: "2 of 3",
    })
    expect(run("CHK-04", phase)).toEqual({
      found: "2 of 3 closed",
      problem: "Not settled yet: CLR-02.",
    })
  })
})

describe("CHK-03 and CHK-04", () => {
  it("pass with the sample, and say what they found", () => {
    expect(run("CHK-03")).toEqual({
      found: "4 of 4 objectives, 5 of 5 questions",
    })
    expect(run("CHK-04")).toEqual({ found: "3 of 3 closed" })
  })

  it("name what is not settled", () => {
    expect(run("CHK-03", noProblem).problem).toBe(
      "Not settled yet: OBJ-04, RQ-04."
    )
    expect(run("CHK-03", problemGone).problem).toBe(
      "Not settled yet: OBJ-03, RQ-03."
    )
  })

  it("say first which table has too few finished rows", () => {
    const few = (table: string, count: number) =>
      withRows(SAMPLE, RESEARCH_AIMS, table, (rows) => rows.slice(0, count))

    expect(run("CHK-03", few("questions", 3)).problem).toBe(
      "Only 3 of 4 research questions are complete."
    )
    expect(run("CHK-03", few("objectives", 2)).problem).toBe(
      "Only 2 of 3 objectives are complete."
    )
    expect(
      run(
        "CHK-04",
        withRows(SAMPLE, RESEARCH_BRIEF, "clarifications", () => [])
      ).problem
    ).toBe("Only 0 of 1 clarifications are complete.")
    expect(run("CHK-03", {}).problem).toBe(
      "Only 0 of 3 objectives are complete."
    )
  })

  it("follow the limit, and say what they need and read", () => {
    const six = { ...startingLimits, min_research_questions: 6 }

    expect(run("CHK-03", SAMPLE, six).problem).toBe(
      "Only 5 of 6 research questions are complete."
    )

    const [third, fourth] = gateOf("04A").checks.slice(2)

    expect(third).toMatchObject({
      screen: RESEARCH_AIMS,
      alsoScreens: [PROBLEM_FILTER],
      limits: ["min_research_questions"],
    })
    expect(third!.needed(six)).toBe(
      "At least 3 objectives, 6 research questions"
    )
    expect(fourth).toMatchObject({ screen: RESEARCH_BRIEF, limits: [] })
    expect(fourth!.needed(six)).toBe("At least 1 clarification, 0 open")
  })
})

describe("the brief", () => {
  const brief = (phase = SAMPLE, limits = startingLimits) =>
    shown(RESEARCH_BRIEF, phase, limits).brief

  it("sums up the sample in four lines", () => {
    expect(brief()).toEqual([
      {
        outcome: "Problems: 4 of 4. Knowledge gaps: 4 of 4",
        target: "At least 3 problems and 3 gaps",
        status: "Passed",
      },
      {
        outcome: "Stakeholders: 5 of 5. Boundaries: 4 of 4",
        target: "At least 4 stakeholders and 4 boundaries",
        status: "Passed",
      },
      {
        outcome: "Objectives: 4 of 4. Questions: 5 of 5",
        target: "At least 3 objectives and 4 questions",
        status: "Passed",
      },
      {
        outcome: "Clarifications: 3 of 3 closed",
        target: "0 open",
        status: "Passed",
      },
    ])
  })

  it("has the fixed rows Section, Source and Owner", () => {
    const field = getTool(RESEARCH_BRIEF)!.fields.find(
      ({ key }) => key === "brief"
    )

    expect(field).toMatchObject({
      readOnly: true,
      fixedRows: [
        {
          section: "Problem & Bias Filter",
          source: "P1.1",
          owner: "PL / DE",
        },
        {
          section: "Stakeholders & Boundaries",
          source: "P1.2",
          owner: "PL / DE",
        },
        {
          section: "Objectives & Research Questions",
          source: "P1.3",
          owner: "DE / AN",
        },
        { section: "Stakeholder Walkthrough", source: "P1.4", owner: "PL" },
      ],
    })
  })

  it.each<[string, Phase, string[]]>([
    [
      "CLR-02 is Open",
      clarificationOpen,
      ["Passed", "Passed", "Passed", "Failed"],
    ],
    // The gap and the objective that named it are wrong now.
    [
      "PRB-03 is removed",
      problemGone,
      ["Failed", "Passed", "Failed", "Passed"],
    ],
    ["nothing is saved", {}, ["Failed", "Failed", "Failed", "Failed"]],
  ])("says how each check stands when %s", (_case, phase, statuses) => {
    expect(brief(phase)).toMatchObject(statuses.map((status) => ({ status })))
    expect(
      gateOf("04A").checks.map(({ id }) =>
        run(id, phase).problem ? "Failed" : "Passed"
      )
    ).toEqual(statuses)
  })

  it("follows the limits in its targets and its status", () => {
    expect(
      brief(SAMPLE, {
        ...startingLimits,
        min_problems: 2,
        min_stakeholders: 5,
        min_research_questions: 6,
      })
    ).toMatchObject([
      { target: "At least 2 problems and 3 gaps", status: "Passed" },
      { target: "At least 5 stakeholders and 4 boundaries", status: "Passed" },
      { target: "At least 3 objectives and 6 questions", status: "Failed" },
      {},
    ])
  })
})

describe("the two screens", () => {
  const errorsOf = (toolId: string, payload: JsonObject) => {
    const checked = validateRecord(
      toolId,
      withoutLastNumbers(toolId, payload),
      { forSubmit: true }
    )

    return checked.ok ? [] : checked.errors
  }

  it("ask for the aim and for every typed cell", () => {
    expect(errorsOf(RESEARCH_AIMS, SAMPLE[RESEARCH_AIMS]!)).toEqual([])
    expect(errorsOf(RESEARCH_BRIEF, SAMPLE[RESEARCH_BRIEF]!)).toEqual([])
    expect(
      errorsOf(RESEARCH_AIMS, { ...SAMPLE[RESEARCH_AIMS], aim: " " })
    ).toMatchObject([{ field: "aim" }])

    for (const [toolId, table, cells] of [
      [RESEARCH_AIMS, "objectives", 6],
      [RESEARCH_AIMS, "questions", 8],
      [RESEARCH_BRIEF, "clarifications", 7],
    ] as const) {
      const bare = withRows(SAMPLE, toolId, table, (rows) =>
        rows.map(({ id }) => ({ id: id! }))
      )

      expect(
        errorsOf(toolId, bare[toolId]!).filter(
          ({ field, row }) => field === table && row === 0
        ),
        table
      ).toHaveLength(cells)
    }
  })

  it("need their least number of rows", () => {
    const short = (toolId: string, table: string, count: number) =>
      withRows(SAMPLE, toolId, table, (rows) => rows.slice(0, count))[toolId]!

    expect(
      errorsOf(RESEARCH_AIMS, short(RESEARCH_AIMS, "objectives", 2))
    ).toEqual([{ field: "objectives", message: "Add at least 3 rows." }])
    expect(
      errorsOf(RESEARCH_BRIEF, short(RESEARCH_BRIEF, "clarifications", 0))
    ).toMatchObject([{ field: "clarifications" }])

    const three = short(RESEARCH_AIMS, "questions", 3)
    const wrong = { field: "questions", message: "Add at least 4 rows." }
    const tool = withLimitedRows(getTool(RESEARCH_AIMS)!, startingLimits)

    expect(limitedRowProblems(RESEARCH_AIMS, three, startingLimits)).toEqual([
      wrong,
    ])
    expect(tableProblems(tool.fields, three)).toContainEqual(wrong)
  })

  it("open on their least number of rows, with the right starts", () => {
    const tables = [RESEARCH_AIMS, RESEARCH_BRIEF].flatMap((toolId) =>
      getTool(toolId)!.fields.flatMap((field) =>
        field.type === "table" && !field.readOnly ? [field] : []
      )
    )

    expect(tables.map(({ startsWithRow }) => startsWithRow)).toEqual([3, 4, 1])
    expect(
      tables.map(({ columns }) =>
        columns.flatMap((column) =>
          "startsAs" in column && column.startsAs ? [column.startsAs] : []
        )
      )
    ).toEqual([["Draft"], ["No", "Draft"], ["Open"]])
  })

  it("refuse a date in the future", () => {
    expect(
      errorsOf(
        RESEARCH_BRIEF,
        withCell(RESEARCH_BRIEF, "clarifications", "CLR-01", {
          date: "2999-01-01",
        })[RESEARCH_BRIEF]!
      )
    ).toMatchObject([{ field: "clarifications", row: 0, column: "date" }])
  })

  it("take either places or No change needed, and say so until it is right", () => {
    const wrongWith = (updatedIn: string) => {
      const payload = withCell(RESEARCH_BRIEF, "clarifications", "CLR-01", {
        updatedIn,
      })[RESEARCH_BRIEF]!

      // The server's, and the page's as it is typed.
      const found = problemsIn(RESEARCH_BRIEF, payload)

      expect(typedProblems(RESEARCH_BRIEF, payload, { fields: [] })).toEqual(
        found
      )

      return found
    }

    expect(wrongWith("P1.1, No change needed")).toEqual([
      {
        field: "clarifications",
        row: 0,
        column: "updatedIn",
        message: "Pick either the places or No change needed.",
      },
    ])
    expect(wrongWith("No change needed")).toEqual([])
    expect(wrongWith("P1.1, Project form, Calendar")).toEqual([])
  })
})
