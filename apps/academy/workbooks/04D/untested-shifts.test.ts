import { describe, expect, it } from "vitest"

import { rankOptions, type Comparison } from "@/lib/option-ranking"

import { clearestOf, untestedOtherWinners } from "./untested-shifts"

// Two criteria that pull in opposite directions, and a third all options meet alike.
const comparison = (
  weights: readonly number[],
  values: readonly (readonly number[])[]
): Comparison => ({
  criteria: weights.map((weight, index) => ({
    id: `C${index + 1}`,
    direction: "higher",
    weight,
  })),
  options: values.map((held, index) => ({
    id: `O${index + 1}`,
    name: `Option ${index + 1}`,
    isIncluded: true,
    values: Object.fromEntries(
      held.map((value, criterion) => [`C${criterion + 1}`, value])
    ),
  })),
})

const opposite = [
  [10, 0, 5],
  [0, 10, 5],
]

const pairs = (changes: ReturnType<typeof untestedOtherWinners>) =>
  changes.map(({ less, more, winner }) => [less, more, winner])

describe("the untested changes of weight", () => {
  it("finds each one that gives another winner, from first and to second", () => {
    expect(
      pairs(
        untestedOtherWinners(comparison([45, 40, 15], opposite), {
          by: 10,
          tested: [],
        })
      )
    ).toEqual([
      ["C1", "C2", "O2"],
      ["C1", "C3", "O2"],
      ["C3", "C2", "O2"],
    ])
  })

  it("leaves out a tested pair, but not the same pair the other way round", () => {
    const close = comparison([45, 40, 15], opposite)

    expect(
      pairs(
        untestedOtherWinners(close, {
          by: 10,
          tested: [
            { more: "C2", less: "C1" },
            { more: "C3", less: "C2" },
          ],
        })
      )
    ).toEqual([
      ["C1", "C3", "O2"],
      ["C3", "C2", "O2"],
    ])
  })

  it("takes all a criterion has, and never more", () => {
    const from = (weight: number) =>
      untestedOtherWinners(
        comparison(
          [50 - weight / 2 + 2, 50 - weight / 2 - 2, weight],
          opposite
        ),
        {
          by: 10,
          tested: [],
        }
      ).filter(({ less }) => less === "C3")

    expect(from(10)).toHaveLength(1)
    expect(from(9)).toEqual([])
  })

  it("counts a shared first place, with no winner", () => {
    const [only, ...others] = untestedOtherWinners(
      comparison([50, 40, 10], opposite),
      { by: 10, tested: [{ more: "C2", less: "C1" }] }
    )

    expect(others).toHaveLength(1)
    expect(only).toEqual({ less: "C1", more: "C3", behind: 0 })
  })

  it("gives nothing without a winner now", () => {
    const tied = comparison([45, 45, 10], opposite)

    expect(rankOptions(tied).winner).toBeUndefined()
    expect(untestedOtherWinners(tied, { by: 10, tested: [] })).toEqual([])
    expect(
      untestedOtherWinners(comparison([45, 40, 5], opposite), {
        by: 10,
        tested: [],
      })
    ).toEqual([])
  })

  it("takes the largest gap as the clearest, and the first of equal ones", () => {
    const of = (less: string, behind: number) => ({ less, more: "C9", behind })

    expect(clearestOf([])).toBeUndefined()
    expect(
      clearestOf([of("C1", 0.1), of("C2", 0.3), of("C3", 0.3)])?.less
    ).toBe("C2")
  })
})
