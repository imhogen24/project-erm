import { describe, expect, it } from "vitest"

import {
  cycleOf,
  lineOf,
  oeeOf,
  studyOf,
  sumOfAll,
  taktOf,
  type LineStation,
} from "./line-capacity"

describe("the takt", () => {
  it.each([
    [480, 30, 1200, 500, [450, 7.5, 9000, 18, 25, 2.4]],
    [600, 60, 1000, 400, [540, 9, 9000, 22.5, 24, 2.5]],
    [480, 30, 1200, undefined, [450, 7.5, 9000]],
    [480, 30, 900, 500, [450, 7.5, 6750, 13.5, 33.333333, 1.8]],
    [480, 30, 0, 500, [450, 7.5]],
    [480, 30, 1200, -1, [450, 7.5, 9000]],
    [1440, 0, 1200, 500, [1440, 24, 28800, 57.6, 25, 2.4]],
    [1441, 0, 1200, 500, []],
    [0, 0, 1200, 500, []],
    [480, 480, 1200, 500, []],
    [480, -1, 1200, 500, []],
    [undefined, 30, 1200, 500, []],
  ])(
    "of a shift of %s with breaks of %s, %s kg/hr and batches of %s kg",
    (shift, breaks, throughput, batch, figures) => {
      const { netTime, shiftHours, shiftOutput, batches, takt, taktRate } =
        taktOf({ shift, breaks, throughput, batch })

      expect(
        [netTime, shiftHours, shiftOutput, batches, takt, taktRate].filter(
          (figure) => figure !== undefined
        )
      ).toEqual(figures)
    }
  )
})

describe("the trials", () => {
  it.each([
    [[11.5, 12, 12.5, 11.8, 12.2], 12, 8.333333, "Normal"],
    [[13.5, 14.2, 14, 14.5, 13.8], 14, 7.142857, "Normal"],
    [[24, 26.5, 28, 25.5, 26], 26, 15.384615, "High variance"],
    [[9.5, 10.2, 10, 10.3, 10], 10, 8, "Normal"],
    [[32, 34.5, 36, 33.5, 34], 34, 11.764706, "Normal"],
    [[10, 10, 10, 9.25, 10.75], 10, 15, "Normal"],
    [[11, 12, 12, 13, undefined], undefined, undefined, undefined],
    [[11, 12, 12, 13, 0], undefined, undefined, undefined],
  ])("%j", (trials, mean, spread, flag) => {
    expect(studyOf(trials)).toEqual(
      mean === undefined ? {} : { mean, spread, flag }
    )
  })
})

describe("the effective cycle at a takt of 25", () => {
  it.each([
    [12, 2.5, 1.5, true, 16, "OK"],
    [14, 3, 4, true, 21, "OK"],
    [26, 4, 5, true, 35, "Over takt"],
    [10, 2, 2, true, 14, "OK"],
    [34, 6, 8, true, 48, "Over takt"],
    [20, 3, 2, true, 25, "OK"],
    [34, 0, 0, true, 34, "Downtime missing"],
    [34, 6, 8, false, 48, "Downtime missing"],
    [undefined, 6, 8, true, undefined, undefined],
    [34, undefined, 8, true, undefined, undefined],
    [34, 6, -1, true, undefined, undefined],
  ])(
    "of %s + %s + %s, included %s",
    (run, setup, downtime, isIncluded, cycle, check) => {
      const found = cycleOf({ run, setup, downtime, isIncluded }, 25)

      expect([found.cycle, found.check]).toEqual([cycle, check])
    }
  )

  it("says nothing of the takt without one, and adds up without a rest", () => {
    const station = { run: 0.1, setup: 0.2, downtime: 0, isIncluded: true }

    expect(cycleOf(station, undefined)).toMatchObject({
      cycle: 0.3,
      check: undefined,
    })
    expect(cycleOf(station, 0.3).check).toBe("OK")
  })
})

const runs = [
  [55, 11.5, 13, 12, 87.8, 37.8, 92.3, 30.7],
  [85, 13.5, 13, 12, 81.1, 48.1, 92.3, 36],
  [110, 22, 10, 9, 75.6, 64.7, 90, 44],
  [60, 9.5, 13, 13, 86.7, 31.7, 100, 27.4],
  [125, 28, 8, 7, 72.2, 68.9, 87.5, 43.6],
] as const

const oeeOfRun = ([loss, ideal, batchesRun, goodBatches]: readonly number[]) =>
  oeeOf({ netTime: 450, loss, ideal, batchesRun, goodBatches })

describe("the OEE", () => {
  it.each(runs)("of %s, %s, %s, %s", (...row) => {
    const { availability, performance, quality, oee } = oeeOfRun(row)

    expect(
      [availability, performance, quality, oee].map((share) =>
        Number(share!.toFixed(1))
      )
    ).toEqual(row.slice(4))
  })

  it("goes above 100% performance with an ideal cycle that is too long", () => {
    expect(oeeOfRun([125, 42, 8, 7]).performance).toBe(103.384615)
  })

  it.each([
    ["a loss as long as the shift", [450, 28, 8, 7]],
    ["a loss below 0", [-1, 28, 8, 7]],
    ["no ideal cycle", [125, 0, 8, 7]],
    ["half a batch", [125, 28, 8.5, 7]],
    ["no batch", [125, 28, 0, 0]],
    ["more good batches than run", [125, 28, 8, 9]],
    ["half a good batch", [125, 28, 8, 6.5]],
  ])("is not there with %s", (_, row) => {
    expect(oeeOfRun(row).oee).toBeUndefined()
  })

  it("is 0 without a good batch, and not there without a net time", () => {
    expect(oeeOfRun([125, 28, 8, 0]).oee).toBe(0)
    expect(
      oeeOf({ loss: 1, ideal: 28, batchesRun: 8, goodBatches: 7 })
    ).toEqual({
      availability: undefined,
      performance: undefined,
      quality: 87.5,
      oee: undefined,
    })
  })
})

describe("the line", () => {
  const cycles = [16, 21, 35, 14, 48]

  const stations: LineStation[] = runs.map((row, index) => ({
    id: `WS-0${index + 1}`,
    cycle: cycles[index],
    batchesRun: row[2],
    oee: oeeOfRun(row).oee,
  }))

  const basis = { batch: 500, shiftHours: 7.5 }

  it("has what it made, what its slowest station could make, and its OEE", () => {
    expect(lineOf(stations, basis)).toEqual({
      longestCycle: { value: 48, ids: ["WS-05"] },
      fewestBatches: 8,
      outputNow: 533.333333,
      capacity: 625,
      lowestOee: { value: 27.444444, ids: ["WS-04"] },
      averageOee: 36.333333,
    })
  })

  it("has no figure one station still misses, and none without stations", () => {
    const short = stations.with(1, {
      id: "WS-02",
      cycle: undefined,
      batchesRun: 13,
      oee: undefined,
    })

    expect(lineOf(short, basis)).toMatchObject({
      longestCycle: undefined,
      fewestBatches: 8,
      outputNow: 533.333333,
      capacity: undefined,
      lowestOee: undefined,
      averageOee: undefined,
    })
    expect(Object.values(lineOf([], basis)).filter(Boolean)).toEqual([])
    expect(sumOfAll(stations, ({ cycle }) => cycle)).toBe(134)
    expect(sumOfAll(short, ({ cycle }) => cycle)).toBeUndefined()
  })
})
