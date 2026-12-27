import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  ACROSS,
  itemGridOf,
  itemGridWorkedOf,
  type ItemGridValue,
} from "@imhogen/engine/fields/item-grid"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { describe, expect, it } from "vitest"

import type { Around } from "@/lib/live-values"
import {
  choiceProblems,
  choiceValues,
  judge,
  meaningOf,
  screeningOf,
  synthesisProblems,
  synthesisValues,
  winnerValues,
} from "@/lib/concept-choice"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { startingLimits } from "@/lib/project-limits"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  MORPH_MATRIX,
} from "@/lib/tool-id"
// The tools, whose IDs the samples are given.
import "@/lib/tools"
import {
  sampleChoice,
  sampleChoiceSettled,
  sampleSynthesis,
} from "@/scripts/db/seed-concept-choice"
import { sampleMatrix } from "@/scripts/db/seed-concepts"

const saved = (toolId: string, sample: JsonObject) =>
  withGivenIds(toolId, undefined, sample)

const matrix = saved(MORPH_MATRIX, sampleMatrix)

const synthesis = saved(CONCEPT_SYNTHESIS, sampleSynthesis)

const choice = saved(BELIEVE_AND_PUGH, sampleChoice)

const settled = saved(BELIEVE_AND_PUGH, sampleChoiceSettled)

type Changes = {
  matrix?: JsonObject
  synthesis?: JsonObject
  choice?: JsonObject
  cap?: number | null
  least?: number
}

const work = (changes: Changes = {}): Around => ({
  records: {
    [MORPH_MATRIX]: changes.matrix ?? matrix,
    [CONCEPT_SYNTHESIS]: changes.synthesis ?? synthesis,
    [BELIEVE_AND_PUGH]: changes.choice ?? choice,
  },
  limits: {
    ...startingLimits,
    budget_cap: changes.cap === undefined ? 4800 : changes.cap,
    min_believe_score: changes.least ?? 0.8,
  },
})

const withConcept = (at: number, cells: JsonObject): JsonObject => ({
  ...synthesis,
  concepts: tableOf(synthesis, "concepts").map((row, index) =>
    index === at ? { ...row, ...cells } : row
  ),
})

const withGrid = (
  payload: JsonObject,
  key: string,
  change: (grid: ItemGridValue) => void
): JsonObject => {
  const grid = structuredClone(itemGridOf(payload[key]))

  change(grid)

  return { ...payload, [key]: grid }
}

const pugh = (change: (grid: ItemGridValue) => void) =>
  withGrid(choice, "pugh", change)

const believe = (change: (grid: ItemGridValue) => void) =>
  withGrid(choice, "believe", change)

const scored = (concept: string, score: number) =>
  pugh(({ cells }) => {
    for (const row of Object.values(cells[concept]!)) {
      row.score = score
    }
  })

// K and C of a concept in every criterion.
const trusted = (concept: string, knowledge: number, confidence: number) =>
  believe(({ cells }) => {
    for (const row of Object.values(cells[concept]!)) {
      Object.assign(row, { knowledge, confidence })
    }
  })

describe("the verdict", () => {
  it.each([
    ["Yes", 3850, 4800, "Pass"],
    ["Partial", 4300, 4800, "Conditional: does not meet every Fixed spec"],
    ["Yes", 9400, 4800, "Fail: GHS 4,600 over the budget cap"],
    ["Yes", 4800, 4800, "Pass"],
    ["No", 3850, 4800, "Fail: does not meet the Fixed specs"],
    ["Partial", 9400, 4800, "Fail: GHS 4,600 over the budget cap"],
    ["Yes", 4800.5, 4800, "Fail: GHS 0.50 over the budget cap"],
    [
      "No",
      9400,
      4800,
      "Fail: does not meet the Fixed specs, GHS 4,600 over the budget cap",
    ],
    ["", 3850, 4800, undefined],
    ["Yes", undefined, 4800, undefined],
    ["Yes", 0, 4800, undefined],
    ["Yes", 3850, null, undefined],
    ["No", 9400, null, undefined],
  ])("of %j at %j with a cap of %j is %j", (meets, cost, cap, text) => {
    expect(screeningOf(meets, cost, cap)?.text).toBe(text)
  })

  it("shows with the path, and follows the cost", () => {
    const shown = (payload: JsonObject) =>
      tableOf(synthesisValues(payload, work()), "concepts").map(
        ({ optionPath, verdict }) => [optionPath, verdict]
      )

    expect(shown(synthesis)).toEqual([
      ["A-A-A-A-A-A-A-A", "Pass"],
      ["B-B-B-B-B-B-B-A", "Conditional: does not meet every Fixed spec"],
      ["C-C-C-C-C-C-C-C", "Fail: GHS 4,600 over the budget cap"],
    ])
    expect(shown(withConcept(0, { cost: 5000 }))[0]![1]).toBe(
      "Fail: GHS 200 over the budget cap"
    )
  })

  it("has a ? in the path for a missing pick, and - with no rows at all", () => {
    const missing = withGrid(synthesis, "path", ({ cells }) => {
      delete cells.C2!["MR-03"]
    })

    const pathIn = (payload: JsonObject, around: Around) =>
      tableOf(synthesisValues(payload, around), "concepts")[1]!.optionPath

    expect(pathIn(missing, work())).toBe("B-B-?-B-B-B-B-A")
    expect(pathIn(synthesis, work({ matrix: {} }))).toBe("-")
  })
})

const shownIn = (key: string, payload = choice) =>
  itemGridWorkedOf(choiceValues(payload, work())[key])

describe("the Believe score", () => {
  it.each([
    [0.9, 0.92, "0.836"],
    [0.55, 0.5, "0.500"],
    [0.3, 0.25, "0.600"],
  ])("of K %d and C %d is %s", (knowledge, confidence, said) => {
    const { cells } = shownIn(
      "believeWorked",
      trusted("C1", knowledge, confidence)
    )

    expect(cells.C1!["1"]).toEqual({ believe: said })
  })

  it("is the average of the eight, as the sheet has them", () => {
    expect(judge(work()).concepts.map((concept) => concept.believe)).toEqual([
      0.8305, 0.62825, 0.664625,
    ])
    expect(shownIn("believeWorked").foot).toEqual({
      average: {
        items: {
          C1: { knowledge: "0.905", confidence: "0.908", believe: "0.831" },
          C2: { knowledge: "0.766", confidence: "0.728", believe: "0.628" },
          C3: { knowledge: "0.698", confidence: "0.666", believe: "0.665" },
        },
      },
      meaning: {
        items: {
          C1: { [ACROSS]: "Highly reliable" },
          C2: { [ACROSS]: "Promising, needs validation" },
          C3: { [ACROSS]: "Promising, needs validation" },
        },
      },
    })
  })

  it("of K 1 and C 0.80 throughout is 0.800, highly reliable, and passes 0.80", () => {
    const even = trusted("C1", 1, 0.8)

    expect(judge(work({ choice: even })).concepts[0]!.believe).toBe(0.8)
    expect(shownIn("believeWorked", even).foot.meaning!.items.C1![ACROSS]).toBe(
      "Highly reliable"
    )
    expect(run("G-2.5", { choice: even })).toEqual({
      found: "C1, Believe 0.800, Pugh 4.79",
    })
  })

  it("is judged as it is and not as it is shown", () => {
    // Seven of 0.80 and one of 0.7976.
    const under = withGrid(trusted("C1", 1, 0.8), "believe", ({ cells }) => {
      Object.assign(cells.C1!["1"]!, { knowledge: 0.98, confidence: 0.81 })
    })

    const { foot } = shownIn("believeWorked", under)

    expect(foot.average!.items.C1).toMatchObject({ believe: "0.800" })
    expect(foot.meaning!.items.C1![ACROSS]).toBe("Promising, needs validation")
    expect(run("G-2.5", { choice: under }).problem).toBe(
      "C1 has a Believe score of 0.7997, below 0.80."
    )
  })

  it.each([
    [0.8, "Highly reliable"],
    [0.7996, "Promising, needs validation"],
    [0.6, "Promising, needs validation"],
    [0.599999, "High uncertainty"],
    [0.4, "High uncertainty"],
    [0.399999, "Not viable"],
    [undefined, "-"],
  ])("of %j means %s", (score, meaning) => {
    expect(meaningOf(score)).toBe(meaning)
  })

  it("is - until all eight are scored", () => {
    const missing = believe(({ cells }) => {
      delete cells.C2!["5"]!.confidence
    })

    const { cells, foot } = shownIn("believeWorked", missing)

    expect(cells.C2!["5"]).toEqual({ believe: "-" })
    expect(foot.average!.items.C2).toEqual({
      knowledge: "0.766",
      confidence: "-",
      believe: "-",
    })
    expect(foot.meaning!.items.C2![ACROSS]).toBe("-")
  })
})

describe("the Pugh score", () => {
  it("is weight by score, and the sum, as the sheet has them", () => {
    const { cells, foot } = shownIn("pughWorked")

    const weighted = (concept: string) =>
      Object.values(cells[concept]!).map((row) => row.weighted)

    expect(weighted("C1")).toEqual(["1.2", "1.2", "0.98", "0.72", "0.69"])
    expect(weighted("C2")).toEqual(["0.8", "0.95", "0.84", "0.645", "0.585"])
    expect(weighted("C3")).toEqual(["1.175", "1.125", "0.36", "0.33", "0.6"])
    expect(foot.total).toEqual({
      own: { weight: "100.0%" },
      items: {
        C1: { weighted: "4.79" },
        C2: { weighted: "3.82" },
        C3: { weighted: "3.59" },
      },
    })
  })
})

describe("the winner", () => {
  const outcome = (changes: Changes = {}) => {
    const { winner, noWinner } = judge(work(changes))

    return winner?.id ?? noWinner
  }

  it("is the highest total among those that pass the screening", () => {
    expect(outcome()).toBe("C1")
    expect(outcome({ choice: scored("C2", 5) })).toBe("C2")
    // C3 fails, so the best of the others.
    expect(outcome({ choice: scored("C3", 5) })).toBe("C1")
    expect(outcome({ synthesis: withConcept(0, { cost: 5000 }) })).toBe("C2")
  })

  it("is none for two equal totals, however they were added up", () => {
    const same = pugh(({ cells }) => {
      cells.C2 = structuredClone(cells.C1!)
    })

    expect(outcome({ choice: same })).toBe("C1 and C2 have the same total.")

    // 4.79 made of other numbers.
    const other = pugh(({ own, cells }) => {
      const weights = [33.3, 33.3, 33.4, 0, 0]

      Object.values(own).forEach((row, index) => {
        row.weight = weights[index]!
      })
      Object.values(cells.C1!).forEach((row, index) => {
        row.score = [4.1, 4.2, 4.3, 1, 1][index]!
      })
      Object.values(cells.C2!).forEach((row, index) => {
        row.score = [4.2, 4.1, 4.3, 1, 1][index]!
      })
    })

    expect(outcome({ choice: other })).toBe("C1 and C2 have the same total.")
  })

  it("is none while the weights do not total 100%", () => {
    expect(
      outcome({
        choice: pugh(({ own }) => {
          own["5"]!.weight = 10
        }),
      })
    ).toBe("The weights total 95.0%.")
  })

  it("is none when every concept fails", () => {
    expect(outcome({ cap: 3000 })).toBe("No concept passes the screening.")
  })

  it.each<[string, Changes, string]>([
    [
      "a Pugh score",
      {
        choice: pugh(({ cells }) => {
          delete cells.C2!["3"]
        }),
      },
      "C2 is not fully scored or screened yet.",
    ],
    [
      "a Confidence",
      {
        choice: believe(({ cells }) => {
          delete cells.C2!["3"]!.confidence
        }),
      },
      "C2 is not fully scored or screened yet.",
    ],
    [
      "a verdict",
      { synthesis: withConcept(1, { meetsFixed: "" }) },
      "C2 is not fully scored or screened yet.",
    ],
    [
      "a weight, though the others total 100%",
      {
        choice: pugh(({ own }) => {
          ;[25, 25, 20, 30].forEach((weight, index) => {
            own[String(index + 1)]!.weight = weight
          })
          delete own["5"]!.weight
        }),
      },
      "C1, C2 and C3 are not fully scored or screened yet.",
    ],
    [
      "all scores",
      { choice: {} },
      "C1, C2 and C3 are not fully scored or screened yet.",
    ],
    [
      "the budget cap",
      { cap: null },
      "The supervisor has not set the budget cap.",
    ],
    ["every concept", { synthesis: {} }, "There are no concepts yet."],
  ])("is none without %s", (_, changes, reason) => {
    expect(outcome(changes)).toBe(reason)
  })

  it("stands in the result, or why there is none, and on Organ & Topology", () => {
    const { result, noWinner, openRisks } = choiceValues(choice, work())

    expect(result).toEqual([
      {
        concept: "C1 Modular Dual-Drum Abrasive Peeler + Perforated Grater",
        screening: "Pass",
        believe: "0.831",
        meaning: "Highly reliable",
        pugh: "4.79",
        result: "Winner",
      },
      {
        concept: "C2 Single-Chamber Brush Peeler & Hammermill Combo",
        screening: "Conditional: does not meet every Fixed spec",
        believe: "0.628",
        meaning: "Promising, needs validation",
        pugh: "3.82",
        result: "-",
      },
      {
        concept: "C3 PLC-Indexed Carborundum Peeler + Servo Grater",
        screening: "Fail: GHS 4,600 over the budget cap",
        believe: "0.665",
        meaning: "Promising, needs validation",
        pugh: "3.59",
        result: "-",
      },
    ])
    expect([noWinner, openRisks]).toEqual(["", "1"])
    expect(choiceValues(choice, work({ cap: 3000 })).noWinner).toBe(
      "No concept passes the screening."
    )
    expect(winnerValues({}, work())).toEqual({
      winningConcept:
        "C1 Modular Dual-Drum Abrasive Peeler + Perforated Grater",
    })
    expect(winnerValues({}, work({ cap: null }))).toEqual({
      winningConcept: "-",
    })
  })
})

const run = (id: string, changes: Changes = {}) =>
  gateOf("02B")
    .checks.find((check) => check.id === id)!
    .run(work(changes))

describe("the checks", () => {
  it("say what the sheet's sample has, and only the open risk fails", () => {
    expect(run("G-2.4")).toEqual({ found: "3 concepts, 2 viable" })
    expect(run("G-2.5")).toEqual({ found: "C1, Believe 0.831, Pugh 4.79" })
    expect(run("G-2.7")).toEqual({
      found: "1",
      problem: "Still open: RSK-C4.",
    })
    expect(run("G-2.7", { choice: settled })).toEqual({ found: "0" })
    expect(run("G-2.7", { choice: {} }).problem).toBe(
      "No risks are filled in yet."
    )
  })

  it("G-2.4 names what is not screened, and concepts that are the same", () => {
    expect(run("G-2.4", { cap: null }).problem).toBe(
      "The supervisor has not set the budget cap."
    )
    expect(
      run("G-2.4", { synthesis: withConcept(1, { cost: null }) }).problem
    ).toBe("Not screened yet: C2.")

    const missing = withGrid(synthesis, "path", ({ cells }) => {
      delete cells.C2!["MR-03"]
    })

    expect(run("G-2.4", { synthesis: missing }).problem).toBe(
      "Not screened yet: C2."
    )

    const same = withGrid(synthesis, "path", ({ cells }) => {
      cells.C2 = structuredClone(cells.C1!)
    })

    expect(run("G-2.4", { synthesis: same }).problem).toBe(
      "C1 and C2 make the same choices."
    )

    const two = {
      ...synthesis,
      concepts: tableOf(synthesis, "concepts").slice(0, 2),
    }

    expect(run("G-2.4", { synthesis: two })).toEqual({
      found: "2 concepts, 2 viable",
      problem: "2 of 3 concepts.",
    })
  })

  it("G-2.4 does not count a pick whose option was renamed", () => {
    const renamed: JsonObject = {
      ...matrix,
      matrix: tableOf(matrix, "matrix").map((row, index) =>
        index === 0
          ? {
              ...row,
              options: [
                { solution: "Another drum" },
                { solution: "Nylon Bristle Brush Drum" },
              ],
            }
          : row
      ),
    }

    expect(run("G-2.4", { matrix: renamed }).problem).toBe(
      "Not screened yet: C1, C3."
    )
  })

  it("G-2.5 names why there is no winner, the specifications, and the score", () => {
    expect(run("G-2.5", { cap: 3000 })).toEqual({
      found: "No winner",
      problem: "No concept passes the screening.",
    })
    expect(
      run("G-2.5", {
        synthesis: withConcept(0, { cost: 5000 }),
        least: 0.6,
      })
    ).toEqual({
      found: "C2, Believe 0.628, Pugh 3.82",
      problem: "C2 wins but does not meet every Fixed specification: DS-002.",
    })
    expect(run("G-2.5", { least: 0.85 }).problem).toBe(
      "C1 has a Believe score of 0.831, below 0.85."
    )
    expect(run("G-2.5", { least: 0.6 }).problem).toBeUndefined()
  })
})

describe("what is wrong", () => {
  const messages = (found: { message: string }[]) =>
    found.map(({ message }) => message)

  it("is nothing in the sheet's sample", () => {
    expect(synthesisProblems(synthesis, work())).toEqual([])
    expect(choiceProblems(choice, work())).toEqual([])
  })

  it.each(["Partial", "No"])(
    "is a %s without a specification",
    (meetsFixed) => {
      expect(
        synthesisProblems(withConcept(1, { meetsFixed, notMet: "" }), work())
      ).toEqual([
        {
          field: "concepts",
          row: 1,
          column: "notMet",
          message: "Pick the specifications it does not meet.",
        },
      ])
    }
  )

  it("is a cost of 0, and two concepts with the same path", () => {
    expect(
      messages(synthesisProblems(withConcept(0, { cost: 0 }), work()))
    ).toEqual(["The cost must be more than 0."])

    const same = withGrid(synthesis, "path", ({ cells }) => {
      cells.C2 = structuredClone(cells.C1!)
    })

    expect(synthesisProblems(same, work())).toEqual([
      { field: "path", message: "C1 and C2 make the same choices." },
    ])
  })

  it("is no evidence, only where a concept has a Confidence of 0.80 or more", () => {
    const without = (row: string, confidence?: number) =>
      choiceProblems(
        believe(({ own, cells }) => {
          delete own[row]

          if (confidence !== undefined) {
            for (const concept of Object.values(cells)) {
              concept[row]!.confidence = confidence
            }
          }
        }),
        work()
      )

    expect(without("3")).toEqual([
      {
        field: "believe",
        row: 2,
        column: "evidence",
        message: "Say what the confidence is based on.",
      },
    ])
    expect(without("3", 0.8)).toHaveLength(1)
    expect(without("3", 0.79)).toEqual([])
  })

  it("is a rationale of 5 characters or fewer, and a weight of 0", () => {
    const withOwn = (own: Record<string, string | number>) =>
      messages(
        choiceProblems(
          pugh((grid) => {
            Object.assign(grid.own["2"]!, own)
          }),
          work()
        )
      )

    expect(withOwn({ rationale: "12345 " })).toEqual([
      "Say why the scores differ.",
    ])
    expect(withOwn({ rationale: "123456" })).toEqual([])
    expect(withOwn({ weight: 0 })).toEqual([
      "The weight must be more than 0.",
      "The weights total 75.0%. They must total 100%.",
    ])
  })
})
