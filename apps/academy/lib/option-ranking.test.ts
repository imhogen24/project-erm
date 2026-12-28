import { describe, expect, it } from "vitest"

import {
  rankOptions,
  rankWithShift,
  weightLeft,
  type Comparison,
  type Criterion,
  type Ranking,
} from "./option-ranking"

const OPTIONS = ["ALT-01", "ALT-02", "ALT-03", "ALT-04", "ALT-05"]

const NAMES = ["Diesel", "Biomass", "Hybrid", "Solar", "Electric"]

// The sheet's sample: the weight, which way is better, and the value of each option.
const SAMPLE = [
  ["CRT-01", 25, "lower", [4.8, 5.2, 3.6, 6.5, 3.9]],
  ["CRT-02", 20, "higher", [0, 65, 88, 100, 15]],
  ["CRT-03", 20, "higher", [4.2, 4, 4.7, 3.1, 4.8]],
  ["CRT-04", 15, "lower", [95, 62, 74, 38, 118]],
  ["CRT-05", 10, "higher", [3.5, 4.4, 4.5, 4.8, 2.5]],
  ["CRT-06", 10, "higher", [4.8, 4.3, 4.6, 2, 3.2]],
] as const

type Changes = {
  weights?: readonly number[]
  leftOut?: readonly string[]
  // The values of a criterion for ALT-01 to ALT-05.
  values?: Readonly<Record<string, readonly (number | undefined)[]>>
  criteria?: (criterion: Criterion) => Criterion
}

const sample = ({
  weights,
  leftOut = [],
  values = {},
  criteria = (criterion) => criterion,
}: Changes = {}): Comparison => ({
  criteria: SAMPLE.map(([id, weight, direction], index) =>
    criteria({ id, direction, weight: weights?.[index] ?? weight })
  ),
  options: OPTIONS.map((id, option) => ({
    id,
    name: NAMES[option]!,
    isIncluded: !leftOut.includes(id),
    values: Object.fromEntries(
      SAMPLE.map(([criterion, , , held]) => [
        criterion,
        (values[criterion] ?? held)[option],
      ])
    ),
  })),
})

const inOrder = (held: ReadonlyMap<string, number> | undefined) =>
  OPTIONS.map((id) => held?.get(id))

const totalsOf = ({ totals }: Ranking) => inOrder(totals)

const CAPEX = { more: "CRT-04", less: "CRT-02", by: 10 }

describe("the base case", () => {
  it.each([
    ["CRT-01", [3.344828, 2.793103, 5, 1, 4.586207]],
    ["CRT-02", [1, 3.6, 4.52, 5, 1.6]],
    ["CRT-03", [3.588235, 3.117647, 4.764706, 1, 5]],
    ["CRT-04", [2.15, 3.8, 3.2, 5, 1]],
    ["CRT-05", [2.73913, 4.304348, 4.478261, 5, 1]],
    ["CRT-06", [5, 4.285714, 4.714286, 1, 2.714286]],
  ])("scores %s from 1 to 5", (criterion, scores) => {
    expect(inOrder(rankOptions(sample()).scores.get(criterion))).toEqual(scores)
  })

  it("adds the weighted scores up, and ranks them", () => {
    const ranking = rankOptions(sample())

    expect(totalsOf(ranking)).toEqual([
      2.850267, 3.470811, 4.506196, 2.8, 2.98798,
    ])
    expect(inOrder(ranking.ranks)).toEqual([4, 2, 1, 5, 3])
    expect(ranking.totalWeight).toBe(100)
    expect(ranking.winner).toEqual({
      id: "ALT-03",
      name: "Hybrid",
      total: 4.506196,
    })
    expect(ranking.noWinner).toBeUndefined()
  })

  it("leaves out an option that is not included, also from the others' scores", () => {
    const ranking = rankOptions(sample({ leftOut: ["ALT-04"] }))

    expect(totalsOf(ranking)).toEqual([
      2.296429,
      2.845909,
      4.721429,
      undefined,
      2.748864,
    ])
    expect(inOrder(ranking.ranks)).toEqual([4, 2, 1, undefined, 3])
    expect(inOrder(ranking.scores.get("CRT-01"))[3]).toBeUndefined()
  })

  it("does not ask for the values of an option that is left out", () => {
    const { winner } = rankOptions(
      sample({
        leftOut: ["ALT-04"],
        values: { "CRT-01": [4.8, 5.2, 3.6, undefined, 3.9] },
      })
    )

    expect(winner?.id).toBe("ALT-03")
  })

  it("scores 3 for all where every value is the same", () => {
    const ranking = rankOptions(
      sample({ values: { "CRT-01": [4, 4, 4, 4, 4] } })
    )

    expect(inOrder(ranking.scores.get("CRT-01"))).toEqual([3, 3, 3, 3, 3])
    // 3.5225356… and 2.5914285… before they are rounded.
    expect(totalsOf(ranking)).toEqual([
      2.76406, 3.522536, 4.006196, 3.3, 2.591429,
    ])
  })
})

describe("no winner", () => {
  const withoutDirection = sample({
    criteria: (criterion) =>
      criterion.id === "CRT-06"
        ? { ...criterion, direction: undefined }
        : criterion,
  })

  it.each<[string, Comparison, string]>([
    ["criteria", { ...sample(), criteria: [] }, "There are no criteria yet."],
    ["options", { ...sample(), options: [] }, "There are no options yet."],
    [
      "included option",
      sample({ leftOut: OPTIONS }),
      "There are no options yet.",
    ],
    ["direction", withoutDirection, "Not complete yet: CRT-06."],
    [
      "weight",
      sample({
        criteria: (criterion) =>
          criterion.id === "CRT-06"
            ? { ...criterion, weight: undefined }
            : criterion,
      }),
      "Not complete yet: CRT-06.",
    ],
    [
      "value",
      sample({ values: { "CRT-03": [4.2, undefined, 4.7, 3.1, 4.8] } }),
      "Values missing: ALT-02.",
    ],
    [
      "full weight",
      sample({ weights: [25, 20, 20, 15, 10, 8] }),
      "The weights total 98.0%.",
    ],
  ])("without %s", (_, comparison, noWinner) => {
    const ranking = rankOptions(comparison)

    expect(ranking.noWinner).toBe(noWinner)
    expect(ranking.winner).toBeUndefined()
    expect(ranking.ranks.size).toBe(0)
  })

  it("says the first reason that applies", () => {
    const unweighed = sample({
      weights: [25, 20, 20, 15, 10, 8],
      values: { "CRT-03": [4.2, undefined, 4.7, 3.1, 4.8] },
    })

    expect(rankOptions(unweighed).noWinner).toBe("Values missing: ALT-02.")
    expect(
      rankOptions({
        ...unweighed,
        criteria: withoutDirection.criteria,
      }).noWinner
    ).toBe("Not complete yet: CRT-06.")
  })

  it("has no score on a criterion with a value missing, and no total", () => {
    const { scores, totals } = rankOptions(
      sample({ values: { "CRT-03": [4.2, undefined, 4.7, 3.1, 4.8] } })
    )

    expect(scores.has("CRT-03")).toBe(false)
    expect(scores.size).toBe(5)
    expect(totals.size).toBe(0)
  })

  it("still adds up weights that are not 100%", () => {
    expect(
      rankOptions(sample({ weights: [25, 20, 20, 15, 10, 8] })).totals.size
    ).toBe(5)
  })

  it("shares a rank between equal totals, and skips the next one", () => {
    const twins = (first: number, second: number) =>
      rankOptions({
        criteria: [{ id: "A", direction: "higher", weight: 100 }],
        options: [first, first, second].map((value, index) => ({
          id: OPTIONS[index + 1]!,
          name: "",
          isIncluded: true,
          values: { A: value },
        })),
      })

    const tied = twins(5, 1)

    expect([...tied.ranks.values()]).toEqual([1, 1, 3])
    expect(tied.noWinner).toBe("ALT-02 and ALT-03 have the same total.")
    expect(tied.winner).toBeUndefined()
    // Equal totals under the winner stop nothing.
    expect([...twins(1, 5).ranks.values()]).toEqual([2, 2, 1])
    expect(twins(1, 5).winner?.id).toBe("ALT-04")
  })
})

describe("some weight moved", () => {
  it.each([
    [CAPEX, [2.965267, 3.490811, 4.374196, 2.8, 2.92798]],
    [
      { more: "CRT-01", less: "CRT-05", by: 10 },
      [2.910837, 3.319687, 4.55837, 2.4, 3.346601],
    ],
    [
      { more: "CRT-06", less: "CRT-02", by: 10 },
      [3.250267, 3.539383, 4.525624, 2.4, 3.099409],
    ],
  ])("as %j", (shift, totals) => {
    const ranking = rankWithShift(sample(), shift)

    expect(totalsOf(ranking)).toEqual(totals)
    expect(ranking.winner?.id).toBe("ALT-03")
  })

  it("changes the winner when the weights are close", () => {
    const close = sample({ weights: [10, 10, 10, 52, 10, 8] })
    const base = rankOptions(close)

    expect(base.winner).toMatchObject({ id: "ALT-03" })
    expect(base.winner!.total).toBeCloseTo(3.92, 2)
    expect(base.totals.get("ALT-04")).toBeCloseTo(3.88, 2)

    const moved = rankWithShift(close, CAPEX)

    expect(moved.winner).toMatchObject({ id: "ALT-04" })
    expect(moved.winner!.total).toBeCloseTo(3.88, 2)
    expect(moved.totals.get("ALT-03")).toBeCloseTo(3.79, 2)

    const less = rankWithShift(close, { ...CAPEX, by: 2 })

    expect(less.winner).toMatchObject({ id: "ALT-03" })
    expect(less.winner!.total).toBeCloseTo(3.89, 2)
    expect(less.totals.get("ALT-04")).toBeCloseTo(3.88, 2)
  })

  it("has no winner where the totals meet", () => {
    const pair: Comparison = {
      criteria: [
        { id: "A", direction: "higher", weight: 55 },
        { id: "B", direction: "higher", weight: 45 },
      ],
      options: [
        { id: "X", name: "", isIncluded: true, values: { A: 10, B: 0 } },
        { id: "Y", name: "", isIncluded: true, values: { A: 0, B: 10 } },
      ],
    }

    const by = (points: number) =>
      rankWithShift(pair, { more: "B", less: "A", by: points })

    expect([...rankOptions(pair).totals.values()]).toEqual([3.2, 2.8])
    expect(rankOptions(pair).winner?.id).toBe("X")
    expect(by(10).winner?.id).toBe("Y")
    expect([...by(5).totals.values()]).toEqual([3, 3])
    expect(by(5).noWinner).toBe("X and Y have the same total.")
  })

  it("says what is left of the weight it is taken from", () => {
    const { criteria } = sample()

    expect(weightLeft(criteria, { less: "CRT-05", by: 10 })).toBe(0)
    expect(weightLeft(criteria, { less: "CRT-05", by: 15 })).toBe(-5)
    expect(weightLeft(criteria, { less: "CRT-99", by: 15 })).toBeUndefined()
  })
})
