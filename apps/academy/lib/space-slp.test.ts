import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { tableOf } from "@/lib/gate"
import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import {
  footprintOf,
  pairsOf,
  spaceProblems,
  unratedPairs,
  zonesOf,
} from "@/lib/space-slp"
import { SPACE_SLP } from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { noCrossTraffic, zonesHaveRoom } from "@/workbooks/03F/gate"
import { spaceSlp } from "@/workbooks/03F/space-slp"
import {
  space,
  withAdded,
  withoutRow,
  withRow,
} from "@/workbooks/03F/testing"

const limits = startingLimits

const limitedTo = (metres: number) => ({
  ...limits,
  min_maintenance_clearance: metres,
})

const live = (payload: JsonObject, metres = 1.2) =>
  liveValues(SPACE_SLP, payload, { limits: limitedTo(metres), records: {} })!

const column = (payload: JsonObject, table: string, key: string) =>
  tableOf(live(payload), table).map((row) => row[key])

const room = (payload: JsonObject | undefined, metres = 1.2) =>
  zonesHaveRoom.run({
    records: { [SPACE_SLP]: payload },
    limits: limitedTo(metres),
  })

const traffic = (payload: JsonObject | undefined) =>
  noCrossTraffic.run({ records: { [SPACE_SLP]: payload }, limits })

const emptyRows = (count: number) => Array.from({ length: count }, () => ({}))

describe("the zones of P6.1", () => {
  it("have the total areas and results of the sheet", () => {
    expect(column(space, "zones", "totalArea")).toEqual([
      "36",
      "48",
      "42",
      "65",
      "45",
      "32",
    ])
    expect(column(space, "zones", "clearanceResult")).toEqual(
      Array.from({ length: 6 }, () => "Pass")
    )
    expect(live(space)).toMatchObject({
      equipmentArea: "181 m²",
      accessTotal: "87 m²",
      footprint: "268 m²",
      narrowest: "1.4 m",
      clearancePassed: "6 of 6",
    })
  })

  it.each([
    [1.2, 1.2, "Pass"],
    [1.19, 1.2, "Too narrow"],
    // Not less than the limit, only what adding up decimals leaves behind.
    [1.1999999999, 1.2, "Pass"],
    [1.4, 1.5, "Too narrow"],
    [1.5, 1.5, "Pass"],
    [0, 1.2, "-"],
    [-2, 1.2, "-"],
    [undefined, 1.2, "-"],
  ])("a clearance of %s with the limit %s is %s", (clearance, limit, result) => {
    const payload = withRow(space, "zones", 2, { clearance: clearance ?? null })

    expect(tableOf(live(payload, limit), "zones")[2]!.clearanceResult).toBe(
      result
    )
  })

  it("add the numbers that are there, and say - for what is not", () => {
    const payload = withRow(space, "zones", 0, { accessArea: null })

    expect(tableOf(live(payload), "zones")[0]!.totalArea).toBe("-")
    expect(live(payload)).toMatchObject({
      equipmentArea: "181 m²",
      accessTotal: "75 m²",
      footprint: "256 m²",
    })
    expect(
      tableOf(
        live(withRow(space, "zones", 0, { accessArea: 0 })),
        "zones"
      )[0]!.totalArea
    ).toBe("24")
    expect(live({ zones: emptyRows(6), pairs: emptyRows(7) })).toMatchObject({
      equipmentArea: "-",
      accessTotal: "-",
      footprint: "-",
      narrowest: "-",
      clearancePassed: "0 of 0",
      pairsApart: "0",
      pairsWithTraffic: "0",
    })
  })

  it("leave a row nobody wrote in out of the count, but not one that is unfinished", () => {
    expect(live(withAdded(space, "zones", { id: "ZN-07" }))).toMatchObject({
      clearancePassed: "6 of 6",
    })
    expect(
      live(withAdded(space, "zones", { id: "ZN-07", name: "Office" }))
    ).toMatchObject({ clearancePassed: "6 of 7" })
  })

  it("give later phases their areas, clearance and footprint", () => {
    expect(zonesOf(space, limits)[2]).toEqual({
      id: "ZN-03",
      name: "Hammer Grating & Hydraulic Press",
      hygieneClass: "Zone 2: Wet Processing",
      equipArea: 28,
      accessArea: 14,
      totalArea: 42,
      clearance: 1.4,
      hasRoom: true,
      isStarted: true,
      isComplete: true,
    })
    expect(footprintOf(space)).toBe(268)
    expect(zonesOf(undefined, limits)).toEqual([])
    expect(footprintOf(undefined)).toBeUndefined()
  })
})

describe("the pairs of P6.1", () => {
  it("are clean on No, cross-traffic on Yes and - until answered", () => {
    expect(column(space, "pairs", "hygiene")).toEqual(
      Array.from({ length: 7 }, () => "Clean")
    )
    expect(live(space)).toMatchObject({
      pairsApart: "2",
      pairsWithTraffic: "0",
    })

    const crossed = withRow(space, "pairs", 4, { crossTraffic: "Yes" })

    expect(column(crossed, "pairs", "hygiene")[4]).toBe("Cross-traffic")
    expect(live(crossed)).toMatchObject({ pairsWithTraffic: "1" })
    expect(
      column(
        withRow(space, "pairs", 4, { crossTraffic: null }),
        "pairs",
        "hygiene"
      )[4]
    ).toBe("-")
  })

  it("give later phases their zones, rating and barrier", () => {
    expect(pairsOf(space)[4]).toEqual({
      id: "SLP-05",
      fromZone: "ZN-01",
      toZone: "ZN-05",
      rating: "X",
      rationale: "Raw soil/microbial contamination vs. finished flour",
      barrier: "Full Wall + Separate Door",
      hasCrossTraffic: false,
      isStarted: true,
      isComplete: true,
    })
  })

  it("must hold every raw zone with every high-care one, in either order", () => {
    expect(unratedPairs(space)).toEqual([])
    expect(
      unratedPairs(
        withRow(space, "pairs", 4, { fromZone: "ZN-05", toZone: "ZN-01" })
      )
    ).toEqual([])
    expect(unratedPairs(withoutRow(space, "pairs", 4))).toEqual([
      "ZN-01 with ZN-05",
    ])
    // A second raw zone needs a pair of its own.
    expect(
      unratedPairs(withRow(space, "zones", 1, { hygieneClass: "Zone 1: Raw / Dirty" }))
    ).toEqual(["ZN-02 with ZN-05"])
  })
})

describe("what is wrong on P6.1", () => {
  const added = (fromZone: string, toZone: string, id = "SLP-08") =>
    withAdded(space, "pairs", { id, fromZone, toZone })

  const at = (field: string, row: number, key: string, message: string) => ({
    field,
    row,
    column: key,
    message,
  })

  it("is nothing with the sheet's answers", () => {
    expect(problemsIn(SPACE_SLP, space)).toEqual([])
  })

  it("is an aisle below 0, and not one of 0", () => {
    expect(
      spaceProblems(withRow(space, "zones", 1, { accessArea: -0.5 }))
    ).toEqual([at("zones", 1, "accessArea", "Enter 0 or more.")])
    expect(spaceProblems(withRow(space, "zones", 1, { accessArea: 0 }))).toEqual(
      []
    )
  })

  it("is a pair of one zone, or of two zones that a row has already", () => {
    expect(spaceProblems(added("ZN-03", "ZN-03"))).toEqual([
      at("pairs", 7, "toZone", "Pick another zone."),
    ])

    const message = "SLP-01 already has these two zones."

    for (const [from, to] of [
      ["ZN-02", "ZN-01"],
      ["ZN-01", "ZN-02"],
    ] as const) {
      expect(spaceProblems(added(from, to))).toEqual([
        at("pairs", 7, "toZone", message),
      ])
    }

    // Half a pair is not one yet.
    expect(spaceProblems(added("ZN-01", ""))).toEqual([])
    expect(spaceProblems(added("ZN-01", "ZN-06"))).toEqual([])
  })

  it("names a row that waits for its ID by the one its save will give it", () => {
    const twice = withAdded(
      { ...added("ZN-01", "ZN-06", "new:1"), lastPair: 7 },
      "pairs",
      { id: "new:2", fromZone: "ZN-06", toZone: "ZN-01" }
    )

    expect(spaceProblems(twice).map(({ message }) => message)).toEqual([
      "SLP-08 already has these two zones.",
    ])
  })

  it("is a pick of a removed zone, and nothing else is said there", () => {
    const messages = typedProblems(
      SPACE_SLP,
      withoutRow(space, "zones", 2),
      spaceSlp
    )

    expect(messages).toEqual(
      expect.arrayContaining([
        at("pairs", 1, "toZone", "ZN-03 is not one of the options"),
        at("pairs", 2, "fromZone", "ZN-03 is not one of the options"),
        { field: "zones", message: "Add at least 6 rows." },
      ])
    )
    expect(messages).toHaveLength(3)
  })

  it("is never said of a renamed zone or a row nobody wrote in", () => {
    expect(
      typedProblems(
        SPACE_SLP,
        withRow(space, "zones", 0, { name: "Reception" }),
        spaceSlp
      )
    ).toEqual([])
    expect(
      typedProblems(
        SPACE_SLP,
        { zones: emptyRows(6), pairs: emptyRows(7) },
        spaceSlp
      )
    ).toEqual([])
  })
})

describe("CHK-01, room for maintenance", () => {
  it("passes with the sheet's answers and says what it needs", () => {
    expect(room(space)).toEqual({ found: "6 of 6, 268 m²" })
    expect(zonesHaveRoom.needed(limitedTo(1.5))).toBe(
      "At least 6 zones, each complete and with 1.5 m or more"
    )
  })

  it("names what is too few, not complete or too narrow", () => {
    expect(room(withoutRow(space, "zones", 5)).problem).toBe(
      "Only 5 of 6 zones."
    )
    expect(room(withRow(space, "zones", 3, { name: "" })).problem).toBe(
      "Not complete: ZN-04."
    )
    expect(room(withRow(space, "zones", 2, { clearance: 1.1 }))).toEqual({
      found: "5 of 6, 268 m²",
      problem: "Too narrow: ZN-03.",
    })
    expect(room(withRow(space, "zones", 2, { clearance: 1.1 }), 1).problem).toBe(
      undefined
    )
    expect(
      room(
        withRow(withoutRow(space, "zones", 5), "zones", 3, {
          clearance: 1,
          hygieneClass: null,
        })
      ).problem
    ).toBe("Only 5 of 6 zones. Not complete: ZN-04. Too narrow: ZN-04.")
    expect(room(undefined).problem).toBe("Only 0 of 6 zones.")
  })

  it.each<JsonObject>([
    { equipArea: 0 },
    { equipArea: -3 },
    { accessArea: -1 },
    { clearance: 0 },
  ])("takes no row with %j for complete", (cells) => {
    expect(room(withRow(space, "zones", 0, cells)).problem).toBe(
      "Not complete: ZN-01."
    )
  })

  it("names five at most", () => {
    expect(room(space, 5).problem).toBe(
      "Too narrow: ZN-01, ZN-02, ZN-03, ZN-04, ZN-05 and 1 more."
    )
  })
})

describe("CHK-02, no cross-traffic", () => {
  it("passes with the sheet's answers", () => {
    expect(traffic(space)).toEqual({ found: "0 with cross-traffic, 7 pairs" })
  })

  it("names what is too few, not complete, crossed or not rated", () => {
    expect(traffic(withoutRow(space, "pairs", 0)).problem).toBe(
      "Only 6 of 7 pairs."
    )
    expect(traffic(withRow(space, "pairs", 1, { barrier: "" })).problem).toBe(
      "Not complete: SLP-02."
    )
    expect(
      traffic(withRow(space, "pairs", 1, { crossTraffic: null })).problem
    ).toBe("Not complete: SLP-02.")
    expect(
      traffic(withRow(space, "pairs", 4, { crossTraffic: "Yes" }))
    ).toEqual({
      found: "1 with cross-traffic, 7 pairs",
      problem: "Cross-traffic: SLP-05.",
    })
    expect(traffic(withoutRow(space, "pairs", 4)).problem).toBe(
      "Only 6 of 7 pairs. Not rated: ZN-01 with ZN-05."
    )
    // Seven rows, and the one that matters is not among them.
    expect(
      traffic(withRow(space, "pairs", 4, { toZone: "ZN-03" })).problem
    ).toBe("Not rated: ZN-01 with ZN-05.")
  })

  it("takes a pair somebody else has, or of a removed zone, for no answer", () => {
    expect(
      traffic(
        withAdded(space, "pairs", {
          ...tableOf(space, "pairs")[0],
          id: "SLP-08",
        })
      ).problem
    ).toBe("Not complete: SLP-08.")
    expect(traffic(withoutRow(space, "zones", 2)).problem).toBe(
      "Not complete: SLP-02, SLP-03."
    )
  })
})
