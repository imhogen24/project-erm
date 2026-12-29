import { validateAgainst } from "@imhogen/engine/records/validate"
import { describe, expect, it } from "vitest"

import { counter, idColumn, screenWith } from "./import-testing"
import { toCorrectIn } from "./to-correct"

const tool = screenWith(
  {
    key: "concepts",
    label: "Concepts",
    type: "table",
    columns: [
      idColumn("C", "lastConcept"),
      { key: "name", label: "Name", type: "text" },
    ],
  },
  counter("lastConcept"),
  {
    key: "scores",
    label: "Pugh matrix",
    type: "itemGrid",
    itemsFrom: { field: "concepts", column: "id", describedBy: "name" },
    itemName: "concept",
    rowName: { one: "criterion", many: "criteria" },
    rows: { added: { least: 1 } },
    before: [{ key: "criterion", label: "Criterion", type: "text" }],
    cells: [
      {
        key: "score",
        label: "Score",
        type: "number",
        min: 1,
        max: 5,
        decimals: 0,
      },
    ],
  }
)

// Every row is scored 9, but the first.
function mistakesIn(count: number) {
  const ids = Array.from({ length: count }, (_, index) => `r${index + 1}`)

  const named = {
    concepts: [{ id: "C1", name: "Drum" }],
    scores: {
      rows: ids,
      own: Object.fromEntries(
        ids.map((id, index) => [id, { criterion: `Criterion ${index + 1}` }])
      ),
      cells: {
        C1: Object.fromEntries(
          ids.map((id, index) => [id, { score: index === 0 ? 3 : 9 }])
        ),
      },
    },
  }

  const checked = validateAgainst(tool, named, { forSubmit: false })

  return { tool, named, errors: checked.ok ? [] : checked.errors }
}

describe("the mistakes of a file in words", () => {
  it("names each wrong cell of a grid once, by its row", () => {
    const problem = "Score must be a number from 1 to 5"

    expect(toCorrectIn(mistakesIn(3))).toEqual([
      { answer: "Pugh matrix, Criterion 2, C1 Score", problem },
      { answer: "Pugh matrix, Criterion 3, C1 Score", problem },
    ])
  })

  it("names thousands of wrong cells of a grid in one go", () => {
    const mistakes = mistakesIn(5001)

    expect(mistakes.errors).toHaveLength(5000)

    const started = performance.now()
    const toCorrect = toCorrectIn(mistakes)

    // Reading the grid again for each error takes far longer.
    expect(performance.now() - started).toBeLessThan(5000)
    expect(toCorrect).toHaveLength(5000)
    expect(toCorrect.at(-1)!.answer).toBe(
      "Pugh matrix, Criterion 5001, C1 Score"
    )
  })
})
