import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import { framedAnswers, framedSuggestions } from "@/scripts/db/samples/rdp-482"
import {
  changesEverywhere,
  noteAt,
  rulesOn,
  savedAs,
  withCells,
  type Rules,
} from "@/server/ai-check/testing-rules"

import { DESIGN_IN_SCOPE } from "../scope-ai"
import { CANNOT_BE_TESTED } from "./ai-check"

const problems = savedAs(PROBLEM_FILTER, framedAnswers[PROBLEM_FILTER])

const context = savedAs(STAKEHOLDER_CONTEXT, framedAnswers[STAKEHOLDER_CONTEXT])

const aims = savedAs(RESEARCH_AIMS, framedAnswers[RESEARCH_AIMS])

const onProblems = (values: JsonObject = problems) =>
  rulesOn(PROBLEM_FILTER, { [PROBLEM_FILTER]: values })

const onContext = (values: JsonObject = context) =>
  rulesOn(STAKEHOLDER_CONTEXT, { [STAKEHOLDER_CONTEXT]: values })

const onAims = (values: JsonObject = aims) =>
  rulesOn(RESEARCH_AIMS, {
    [RESEARCH_AIMS]: values,
    [PROBLEM_FILTER]: problems,
  })

const [newNeed] = framedSuggestions[PROBLEM_FILTER]

const [newLink, untestable] = framedSuggestions[RESEARCH_AIMS]

const NEED = "Moisture must fall from 45% WB to <=10% WB in <15 s."

// The table and column of every change that is left when the AI changes all it was sent. A
// number nobody wrote would make each a note, so the new values have a new word instead.
function changedCells(rules: Rules) {
  const left = rules.leftOf(
    changesEverywhere(rules).map((each) => ({
      ...each,
      cells: each.cells.map(({ cell, value }) => ({
        cell,
        value: value?.replace(/ 1$/, " again") ?? null,
      })),
    }))
  )

  expect(left.filter(({ mode }) => mode === "addition")).toEqual([])

  return [
    ...new Set(
      left.flatMap(({ mode, tableKey, cells }) =>
        mode === "change"
          ? Object.keys(cells).map((cell) => `${tableKey}.${cell}`)
          : []
      )
    ),
  ].toSorted()
}

describe("P1.1 Problem & Bias Filter", () => {
  it("sends the texts, and nothing a student confirms or ranks", () => {
    const { text, sent } = onProblems()

    expect(text).toContain("Install a flash dryer so that moisture falls")
    expect(text).toContain("150 kVA diesel electric flash dryer")
    expect(text).toContain("Over/under-sized flash dryer duct length.")

    for (const never of ["Verified", "Severity", "Mapped", "biasRemoved"]) {
      expect(text).not.toContain(never)
    }

    expect(Object.keys(sent.screen.tables)).toEqual(["problems", "gaps"])
  })

  it("takes the solution out of a need", () => {
    expect(onProblems().leftOf([newNeed!])).toMatchObject([
      {
        kind: "solution_not_problem",
        mode: "change",
        rowId: "PRB-01",
        cells: { need: NEED },
      },
    ])
  })

  it("makes a need with a number nobody wrote a note", () => {
    expect(
      onProblems().leftOf([
        {
          ...newNeed!,
          cells: [{ cell: "need", value: "Moisture must fall to 8% WB" }],
        },
      ])
    ).toMatchObject([{ mode: "note", rowId: "PRB-01", cells: {} }])
  })

  it("drops a change to Bias Removed?, which is not sent", () => {
    expect(
      onProblems().leftOf([
        {
          ...newNeed!,
          row: "PRB-02",
          cells: [{ cell: "biasRemoved", value: "Yes" }],
        },
      ])
    ).toEqual([])
  })

  const moving = (solution: string, cells: JsonObject) =>
    onProblems(withCells(problems, "problems", "PRB-01", cells)).leftOf([
      {
        ...newNeed!,
        cells: [
          { cell: "need", value: NEED },
          { cell: "solution", value: solution },
        ],
      },
    ])

  it.each(["", "None"])(
    "moves the solution from the need where the cell holds %j",
    (solution) => {
      expect(moving("Flash dryer", { solution })).toMatchObject([
        {
          mode: "change",
          cells: { need: NEED, solution: "Flash dryer" },
        },
      ])
    }
  )

  it("only points out a solution that is not in the row, or over another one", () => {
    const only = [{ mode: "note", rowId: "PRB-01", cells: {} }]

    expect(moving("Drum dryer", { solution: "" })).toMatchObject(only)
    expect(
      moving("Flash dryer", { solution: "Use a solar tent" })
    ).toMatchObject(only)
  })

  it("does not call a solution one in the column for solutions", () => {
    const at = (cell: string) =>
      onProblems().leftOf([
        noteAt("solution_not_problem", ["problems", "PRB-01", cell], {
          quote: "flash dryer",
        }),
      ])

    expect(at("solution")).toEqual([])
    expect(at("evidenceGap")).toEqual([])
    expect(at("symptom")).toHaveLength(1)
  })

  // Premature Solution is full on every row, and only an empty one can be filled.
  it("can change the texts the issue names and no other cell", () => {
    expect(changedCells(onProblems())).toEqual([
      "gaps.description",
      "problems.evidenceGap",
      "problems.need",
      "problems.symptom",
    ])
  })
})

describe("P1.2 Stakeholder & Context", () => {
  it("sends the boundaries and no stakeholder", () => {
    const { text } = onContext()

    expect(text).toContain("Detailed CAD of the full dryer plant")
    expect(text).toContain("Academic budget cap")

    for (const never of ["Mensah-Bonsu", "Kumasi Mill", "STK-", "Policy S01"]) {
      expect(text).not.toContain(never)
    }
  })

  it("keeps a design in the scope on Included alone", () => {
    const at = (cell: string, quote: string) =>
      onContext().leftOf([
        noteAt(DESIGN_IN_SCOPE, ["boundaries", "BND-03", cell], { quote }),
      ])

    expect(at("included", "Detailed CAD")).toHaveLength(1)
    expect(at("excluded", "civil works")).toEqual([])
  })

  it("can change what is included and excluded and no other cell", () => {
    expect(changedCells(onContext())).toEqual([
      "boundaries.excluded",
      "boundaries.included",
    ])
  })
})

describe("P1.3 Aims, Questions & Hypotheses", () => {
  it("sends the inquiry with the problems of P1.1, and no status", () => {
    const { text } = onAims()

    expect(text).toContain("Find out whether a dryer heated by sun")
    expect(text).toContain("Flash-dried flour scorches")
    expect(text).toContain("A higher air velocity is better for drying.")

    for (const never of [
      "Locked",
      "Verified",
      "Fixed-speed blower",
      "Answerable",
    ]) {
      expect(text).not.toContain(never)
    }
  })

  const linkTo = (value: string) =>
    onAims().leftOf([{ ...newLink!, cells: [{ cell: "problems", value }] }])

  it("links an objective to a problem that is there, and only points out one that is not", () => {
    expect(linkTo("PRB-03")).toMatchObject([
      {
        kind: "does_not_fit_source",
        mode: "change",
        cells: { problems: "PRB-03" },
        held: { problems: "PRB-04" },
      },
    ])
    expect(linkTo("PRB-09")).toMatchObject([{ mode: "note", cells: {} }])
  })

  it("does the same for the objective of a question", () => {
    const at = (value: string) =>
      onAims().leftOf([
        {
          ...newLink!,
          table: "questions",
          row: "RQ-01",
          cells: [{ cell: "objectives", value }],
        },
      ])

    expect(at("OBJ-02")).toMatchObject([{ mode: "change" }])
    expect(at("OBJ-09")).toMatchObject([{ mode: "note", cells: {} }])
  })

  it("keeps each kind where it belongs", () => {
    const { leftOf } = onAims()

    expect(leftOf([untestable!])).toMatchObject([
      { kind: CANNOT_BE_TESTED, mode: "note", rowId: "RQ-01" },
    ])
    expect(
      leftOf([
        // A link is no wording, an objective is no hypothesis.
        { ...newLink!, kind: "vague_word" },
        { ...untestable!, table: "objectives", row: "OBJ-01" },
        { ...untestable!, kind: "solution_not_problem" },
        {
          ...untestable!,
          table: "objectives",
          row: "OBJ-01",
          cells: [{ cell: "statement", value: null }],
        },
      ])
    ).toEqual([])
  })

  it("can change the aim, by the words of the team", () => {
    const aim = (kind: string) =>
      onAims().leftOf([
        {
          kind,
          mode: "change",
          table: null,
          row: null,
          secondRow: null,
          cells: [
            { cell: "aim", value: "Find out how to dry mash to 10% moisture." },
          ],
          why: "",
          quote: "a dryer heated by sun",
        },
      ])

    expect(aim("solution_not_problem")).toMatchObject([
      {
        mode: "change",
        tableKey: "",
        reason: "Write what is needed, not what would solve it.",
      },
    ])
    expect(aim(CANNOT_BE_TESTED)).toEqual([])
  })

  it("can change the texts the issue names and no other cell", () => {
    expect(changedCells(onAims())).toEqual([
      "objectives.criterion",
      "objectives.statement",
      "questions.dependent",
      "questions.hypothesis",
      "questions.independent",
      "questions.question",
    ])
  })
})

it("has no rules for the Research Brief", () => {
  expect(screenAiCheckOf(RESEARCH_BRIEF)).toBeUndefined()
})
