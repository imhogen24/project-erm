import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { tableOf } from "@/lib/gate"
import {
  chooseLayout,
  layoutProblems,
  winningLayoutOf,
} from "@/lib/layout-trade-off"
import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits as limits } from "@/lib/project-limits"
import { LAYOUT_TRADE_OFF, SPACE_SLP } from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { layoutWins, movesMeasured } from "@/workbooks/03F/gate"
import { layoutTradeOff } from "@/workbooks/03F/layout-trade-off"
import {
  layouts,
  space,
  withAdded,
  withoutRow,
  withRow,
} from "@/workbooks/03F/testing"

const around = (payload: JsonObject, zones: JsonObject = space) => ({
  records: { [SPACE_SLP]: zones, [LAYOUT_TRADE_OFF]: payload },
  limits,
})

const live = (payload: JsonObject, zones = space) =>
  liveValues(LAYOUT_TRADE_OFF, payload, around(payload, zones))!

const moved = (payload: JsonObject, zones = space) =>
  movesMeasured.run(around(payload, zones))

const won = (payload: JsonObject) => layoutWins.run(around(payload))

const messages = (payload: JsonObject) =>
  layoutProblems(payload).map(({ message }) => message)

// Every criterion with other scores.
const scored = (change: (row: JsonObject) => JsonObject): JsonObject => ({
  ...layouts,
  criteria: tableOf(layouts, "criteria").map((row) => ({
    ...row,
    ...change(row),
  })),
})

const withWeight = (weight: number | null) =>
  withRow(layouts, "criteria", 0, { weight })

const NO_WINNER = { winningLayout: "-" }

const OUT_OF_RANGE = "Enter a score from 1 to 5, with at most one decimal."

describe("the moves of P6.2", () => {
  it("have the moments and the shortest path of the sheet", () => {
    expect(tableOf(live(layouts), "moves")).toEqual(
      ["5,175", "3,680", "2,600", "1,305", "1,150"].map((bestMoment) => ({
        bestMoment,
        shortestPath: "Layout B",
      }))
    )
    expect(live(layouts)).toMatchObject({
      massMoved: "3,110 kg/hr",
      distanceAMoment: "26,005",
      distanceBMoment: "13,910",
      distanceCMoment: "18,085",
      lowestMoment: "Layout B: U-Cell Zoned",
    })
  })

  it("name every layout with the shortest distance", () => {
    const pathOf = (cells: JsonObject) =>
      tableOf(live(withRow(layouts, "moves", 0, cells)), "moves")[0]

    expect(pathOf({ distanceA: 4.5 })).toEqual({
      bestMoment: "5,175",
      shortestPath: "Layout A, Layout B",
    })
    expect(pathOf({ distanceA: 4.5, distanceC: 4.5 })).toMatchObject({
      shortestPath: "Layout A, Layout B, Layout C",
    })
    expect(pathOf({ distanceC: 2 })).toEqual({
      bestMoment: "2,300",
      shortestPath: "Layout C",
    })
    expect(pathOf({ distanceA: null })).toEqual({
      bestMoment: "-",
      shortestPath: "-",
    })
    expect(pathOf({ mass: 0 })).toEqual({
      bestMoment: "-",
      shortestPath: "Layout B",
    })
  })

  it("count for a layout only when they are complete", () => {
    // Without MOV-05, which has a distance for two layouts only.
    expect(
      live(withRow(layouts, "moves", 4, { distanceC: null }))
    ).toMatchObject({
      massMoved: "3,110 kg/hr",
      distanceAMoment: "23,245",
      distanceBMoment: "12,760",
      distanceCMoment: "16,245",
    })
    expect(live({ layouts: tableOf(layouts, "layouts") })).toMatchObject({
      massMoved: "-",
      distanceAMoment: "-",
      lowestMoment: "-",
    })
  })

  it("name every layout with the lowest flow moment", () => {
    const same = {
      ...layouts,
      moves: tableOf(layouts, "moves").map((row) => ({
        ...row,
        distanceA: row.distanceB!,
      })),
    }

    expect(live(same)).toMatchObject({
      lowestMoment: "Layout A: Linear, Layout B: U-Cell Zoned",
    })
    expect(moved(same).found).toBe("5 of 5, lowest Layout A, Layout B")
  })
})

describe("the winner of P6.2", () => {
  it("has the highest total of the sheet", () => {
    expect(live(layouts)).toMatchObject({
      totalWeight: "100%",
      scoreAWeighted: "3.18",
      scoreBWeighted: "4.685",
      scoreCWeighted: "3.965",
      winningLayout: "Layout B: U-Cell Zoned",
    })
    expect(winningLayoutOf(layouts)).toEqual({
      layout: "Layout B",
      name: "U-Cell Zoned",
      total: 4.685,
    })
  })

  it("is whichever layout has it", () => {
    const swapped = scored(({ scoreA, scoreB }) => ({
      scoreA: scoreB!,
      scoreB: scoreA!,
    }))

    expect(live(swapped)).toMatchObject({
      scoreAWeighted: "4.685",
      winningLayout: "Layout A: Linear",
    })
    expect(won(swapped)).toEqual({ found: "Layout A: Linear, 4.685" })
    expect(winningLayoutOf(scored(() => ({ scoreC: 5 })))?.layout).toBe(
      "Layout C"
    )
  })

  it("is nobody when the highest total is shared", () => {
    const tied = scored(({ scoreB }) => ({ scoreA: scoreB! }))

    expect(live(tied)).toMatchObject(NO_WINNER)
    expect(won(tied)).toEqual({
      found: "-",
      problem: "Layout A and Layout B have the same total.",
    })
    expect(chooseLayout(scored(() => ({ scoreA: 3, scoreB: 3, scoreC: 3 })))).toEqual(
      { tie: "Layout A, Layout B and Layout C have the same total." }
    )
    // Two that share a lower total stop nothing.
    expect(
      winningLayoutOf(scored(({ scoreA }) => ({ scoreC: scoreA! })))?.layout
    ).toBe("Layout B")
  })

  it("is nobody while the weights do not total 100% or a criterion is not complete", () => {
    expect(live(withWeight(25))).toMatchObject({
      ...NO_WINNER,
      totalWeight: "95%",
      scoreBWeighted: "4.44",
    })
    expect(live(withRow(layouts, "criteria", 1, { rationale: "" }))).toMatchObject(
      { ...NO_WINNER, scoreBWeighted: "4.685" }
    )
    expect(live(withRow(layouts, "criteria", 1, { scoreA: null }))).toMatchObject(
      { ...NO_WINNER, scoreAWeighted: "-", scoreBWeighted: "4.685" }
    )
    // A row nobody has written in is not complete, and in no total.
    expect(
      live(withAdded(layouts, "criteria", { id: "CRT-06" }))
    ).toMatchObject({ ...NO_WINNER, scoreBWeighted: "4.685" })
    expect(winningLayoutOf(undefined)).toBeUndefined()
  })

  it("adds up weights with decimals", () => {
    const thirds = {
      ...layouts,
      criteria: [33.3, 33.3, 33.4, 0.1, 0.2].map((weight, index) => ({
        ...tableOf(layouts, "criteria")[index],
        weight: index === 2 ? 33.1 : weight,
      })),
    }

    expect(live(thirds)).toMatchObject({ totalWeight: "100%" })
    expect(messages(thirds)).toEqual([])
  })
})

describe("what is wrong on P6.2", () => {
  it("is nothing with the sheet's answers", () => {
    expect(problemsIn(LAYOUT_TRADE_OFF, layouts, around(layouts))).toEqual([])
  })

  it("is a move that ends where it starts, but not one that goes outside", () => {
    expect(
      layoutProblems(withRow(layouts, "moves", 0, { toZone: "ZN-01" }))
    ).toEqual([
      {
        field: "moves",
        row: 0,
        column: "toZone",
        message: "Pick another zone.",
      },
    ])
    expect(
      layoutProblems(withRow(layouts, "moves", 4, { toZone: "ZN-02" }))
    ).toEqual([])
  })

  it.each([
    [0.9, false],
    [1, true],
    [4.9, true],
    [5, true],
    [5.1, false],
    [4.85, false],
    [0, false],
    [-3, false],
  ])("a score of %s is right: %s", (scoreC, isRight) => {
    const payload = withRow(layouts, "criteria", 2, { scoreC })

    expect(layoutProblems(payload)).toEqual(
      isRight
        ? []
        : [
            {
              field: "criteria",
              row: 2,
              column: "scoreC",
              message: OUT_OF_RANGE,
            },
          ]
    )
    expect(winningLayoutOf(payload) !== undefined).toBe(isRight)
  })

  it("is a weight of 0, and weights with another total", () => {
    expect(layoutProblems(withWeight(0))).toEqual([
      {
        field: "criteria",
        row: 0,
        column: "weight",
        message: "The weight must be more than 0.",
      },
      {
        field: "criteria",
        message: "The weights total 70%. They must total 100%.",
      },
    ])
    expect(messages(withWeight(25))).toEqual([
      "The weights total 95%. They must total 100%.",
    ])
    expect(messages(withWeight(30.5))).toEqual([
      "The weights total 100.5%. They must total 100%.",
    ])
  })

  it("is not said of rows nobody has written in", () => {
    const empty = Array.from({ length: 5 }, () => ({}))

    expect(
      typedProblems(
        LAYOUT_TRADE_OFF,
        {
          moves: empty.map(() => ({ goesTo: "Another zone" })),
          criteria: empty,
        },
        layoutTradeOff,
        around({})
      )
    ).toEqual([])
    expect(
      typedProblems(
        LAYOUT_TRADE_OFF,
        withoutRow(layouts, "moves", 0),
        layoutTradeOff,
        around({})
      )
    ).toContainEqual({ field: "moves", message: "Add at least 5 rows." })
  })
})

describe("CHK-03, moves measured in every layout", () => {
  it("passes with the sheet's answers", () => {
    expect(moved(layouts)).toEqual({ found: "5 of 5, lowest Layout B" })
  })

  it("names what is missing", () => {
    expect(moved(withRow(layouts, "layouts", 2, { name: " " })).problem).toBe(
      "Name every layout."
    )
    expect(moved(withoutRow(layouts, "moves", 0)).problem).toBe(
      "Only 4 of 5 moves."
    )
    expect(moved(withRow(layouts, "moves", 2, { material: "" }))).toEqual({
      found: "4 of 5, lowest Layout B",
      problem: "Not complete: MOV-03.",
    })
    expect(
      moved(
        withRow(withoutRow(layouts, "moves", 4), "layouts", 0, { name: "" })
      ).problem
    ).toBe("Only 4 of 5 moves. Name every layout.")
    expect(moved({})).toEqual({
      found: "0 of 0, lowest -",
      problem: "Only 0 of 5 moves. Name every layout.",
    })
  })

  it.each<JsonObject>([
    { mass: 0 },
    { distanceB: -1 },
    { distanceC: null },
    { toZone: null },
    { toZone: "ZN-01" },
    { fromZone: null },
  ])("takes no move with %j for complete", (cells) => {
    expect(moved(withRow(layouts, "moves", 0, cells)).problem).toBe(
      "Not complete: MOV-01."
    )
  })

  it("takes a zone that was removed for no answer, and a renamed one for the same", () => {
    expect(moved(layouts, withoutRow(space, "zones", 2)).problem).toBe(
      "Not complete: MOV-02, MOV-03."
    )
    expect(
      moved(layouts, withRow(space, "zones", 2, { name: "Pressing" })).problem
    ).toBeUndefined()
  })
})

describe("CHK-04, a layout wins", () => {
  it("passes with the sheet's answers", () => {
    expect(won(layouts)).toEqual({ found: "Layout B: U-Cell Zoned, 4.685" })
  })

  it("names what is missing", () => {
    expect(won(withRow(layouts, "criteria", 1, { criterion: "" }))).toEqual({
      found: "-",
      problem: "Not complete: CRT-02.",
    })
    expect(won(withWeight(25))).toEqual({
      found: "-",
      problem: "The weights total 95%. They must total 100%.",
    })
    expect(
      won(
        withRow(withoutRow(layouts, "criteria", 4), "criteria", 0, {
          weight: 40,
        })
      ).problem
    ).toBe("Only 4 of 5 criteria.")
    expect(won(withoutRow(layouts, "criteria", 4)).problem).toBe(
      "Only 4 of 5 criteria. The weights total 90%. They must total 100%."
    )
    expect(won(withWeight(0)).problem).toBe(
      "Not complete: CRT-01. The weights total 70%. They must total 100%."
    )
  })
})
