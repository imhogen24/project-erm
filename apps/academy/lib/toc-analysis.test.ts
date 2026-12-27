import { describe, expect, it } from "vitest"

import {
  isGainBelowNeeded,
  neededGainOf,
  potentialGainOf,
  stationPrioritiesOf,
  summaryAmount,
  utilizationText,
} from "@/lib/toc-analysis"
import { BOTTLENECK, WITHIN_TAKT } from "@/workbooks/03B/toc-columns"

describe("station priorities and utilization", () => {
  it("works out every station of the sample cassava line", () => {
    const stations = [
      { id: "WS-01", cycle: 16 },
      { id: "WS-02", cycle: 21 },
      { id: "WS-03", cycle: 35 },
      { id: "WS-04", cycle: 14 },
      { id: "WS-05", cycle: 48 },
    ]

    expect(
      stationPrioritiesOf(stations, 25).map(
        ({ id, utilization, status, priority }) => [
          id,
          utilizationText(utilization),
          status,
          priority,
        ]
      )
    ).toEqual([
      ["WS-01", "64%", WITHIN_TAKT, "4 - Low"],
      ["WS-02", "84%", WITHIN_TAKT, "3 - Low"],
      ["WS-03", "140%", BOTTLENECK, "2 - Secondary"],
      ["WS-04", "56%", WITHIN_TAKT, "5 - Low"],
      ["WS-05", "192%", BOTTLENECK, "1 - Primary"],
    ])
  })

  it("marks a station equal to takt as within takt, and still primary when longest", () => {
    const [only] = stationPrioritiesOf(
      [
        { id: "WS-01", cycle: 25 },
        { id: "WS-02", cycle: 20 },
      ],
      25
    )

    expect([
      utilizationText(only?.utilization),
      only?.status,
      only?.priority,
    ]).toEqual(["100%", WITHIN_TAKT, "1 - Primary"])
  })

  it("gives equal longest cycles the same priority 1 - Primary and skips rank 2", () => {
    const result = stationPrioritiesOf(
      [
        { id: "WS-01", cycle: 48 },
        { id: "WS-02", cycle: 48 },
        { id: "WS-03", cycle: 30 },
        { id: "WS-04", cycle: 20 },
      ],
      25
    )

    expect(
      result.map(({ id, utilization, status, priority }) => [
        id,
        utilizationText(utilization),
        status,
        priority,
      ])
    ).toEqual([
      ["WS-01", "192%", BOTTLENECK, "1 - Primary"],
      ["WS-02", "192%", BOTTLENECK, "1 - Primary"],
      ["WS-03", "120%", BOTTLENECK, "3 - Secondary"],
      ["WS-04", "80%", WITHIN_TAKT, "4 - Low"],
    ])
  })

  it("leaves utilization, status and priority undefined for a station not timed yet", () => {
    const result = stationPrioritiesOf(
      [
        { id: "WS-01", cycle: undefined },
        { id: "WS-02", cycle: 20 },
      ],
      25
    )

    expect(result[0]).toEqual({ id: "WS-01", takt: 25 })
    expect(utilizationText(result[0]?.utilization)).toBe("-")
  })

  it("rounds to six decimals before comparing cycle against takt and other stations", () => {
    const [station] = stationPrioritiesOf(
      [{ id: "WS-01", cycle: 25 + 1e-8 }],
      25
    )

    expect(station?.status).toBe(WITHIN_TAKT)
    expect(station?.priority).toBe("1 - Primary")

    const tied = stationPrioritiesOf(
      [
        { id: "WS-01", cycle: 30.0000004 },
        { id: "WS-02", cycle: 30.0000001 },
      ],
      25
    )

    expect(tied.map(({ priority }) => priority)).toEqual([
      "1 - Primary",
      "1 - Primary",
    ])
  })

  it("handles a missing takt by keeping rank 1 as Primary and omitting Secondary/Low", () => {
    const result = stationPrioritiesOf(
      [
        { id: "WS-01", cycle: 40 },
        { id: "WS-02", cycle: 20 },
      ],
      undefined
    )

    expect(result[0]).toMatchObject({
      utilization: undefined,
      status: undefined,
      priority: "1 - Primary",
    })
    expect(result[1]).toMatchObject({
      utilization: undefined,
      status: undefined,
      priority: undefined,
    })
  })
})

describe("gain calculations", () => {
  it("sums non-negative gains and returns undefined when none are entered", () => {
    expect(potentialGainOf([420, 240, 0, 60])).toBe(720)
    expect(potentialGainOf([0])).toBe(0)
    expect(potentialGainOf([undefined, -5])).toBeUndefined()
    expect(potentialGainOf([])).toBeUndefined()
  })

  it("works out the gain the line needs as at least 0", () => {
    expect(summaryAmount(neededGainOf(1200, 533.333333))).toBe("666.7")
    expect(neededGainOf(1200, 1400)).toBe(0)
    expect(neededGainOf(1200, 1200)).toBe(0)
    expect(neededGainOf(undefined, 533.333333)).toBeUndefined()
    expect(neededGainOf(1200, undefined)).toBeUndefined()
  })

  it("compares potential gain against needed gain after rounding to six decimals", () => {
    expect(isGainBelowNeeded(720, 666.666667)).toBe(false)
    expect(isGainBelowNeeded(580, 666.666667)).toBe(true)
    expect(isGainBelowNeeded(666.666667, 666.666667)).toBe(false)
    expect(isGainBelowNeeded(666.6666669, 666.666667)).toBe(false)
    expect(isGainBelowNeeded(undefined, 666.666667)).toBe(false)
  })
})
