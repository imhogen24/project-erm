import { describe, expect, it } from "vitest"

import { carriedRows, compareFacts } from "./carried-changes"
import type { CarriedFact } from "./carried-result"

const length: CarriedFact = {
  key: "length",
  label: "Length",
  value: 1800,
  unit: "mm",
}

const duty: CarriedFact = {
  key: "duty",
  label: "Design Duty",
  value: "1,150 kg/hr",
}

const LENGTH = { key: "length", label: "Length", value: "1800 mm" }

const DUTY = { key: "duty", label: "Design Duty", value: "1,150 kg/hr" }

describe("the carried facts beside those of today", () => {
  it("are the same when every value is, wherever it stands and whatever it is called", () => {
    expect(
      compareFacts(
        [length, duty],
        [duty, { ...length, label: "Machine length" }]
      )
    ).toEqual({ rows: [LENGTH, DUTY], hasChanged: false })
  })

  it.each<[string, Partial<CarriedFact>, string]>([
    ["value", { value: 1600 }, "1600 mm"],
    ["unit", { unit: "cm" }, "1800 cm"],
  ])("say what another %s is now, in that row only", (_, change, now) => {
    expect(
      compareFacts([length, duty], [{ ...length, ...change }, duty])
    ).toEqual({ rows: [{ ...LENGTH, now }, DUTY], hasChanged: true })
  })

  it("say Removed for one that is gone", () => {
    expect(compareFacts([length, duty], [duty])).toEqual({
      rows: [{ ...LENGTH, now: "Removed" }, DUTY],
      hasChanged: true,
    })
  })

  it("say Removed for one that is gone and itself read Removed", () => {
    const guard = { key: "guard", label: "Guard", value: "Removed" }

    expect(compareFacts([guard, duty], [duty])).toEqual({
      rows: [{ ...guard, now: "Removed" }, DUTY],
      hasChanged: true,
    })
    expect(compareFacts([guard], [guard]).hasChanged).toBe(false)
  })

  it("end with one that is new, which was not carried", () => {
    expect(compareFacts([duty], [length, duty])).toEqual({
      rows: [DUTY, { key: "length", label: "Length", now: "1800 mm" }],
      hasChanged: true,
    })
  })

  const takt = (value: number): CarriedFact => ({
    key: "takt",
    label: "Takt time",
    value,
    unit: "min",
  })

  it("show a number with two decimals at most", () => {
    expect(carriedRows([takt(33.333333)])).toEqual([
      { key: "takt", label: "Takt time", value: "33.33 min" },
    ])
    expect(compareFacts([takt(33.333333)], [takt(25)]).rows).toMatchObject([
      { value: "33.33 min", now: "25 min" },
    ])
  })

  it("notice a change that two decimals do not show", () => {
    expect(compareFacts([takt(33.333333)], [takt(33.334)])).toEqual({
      rows: [
        {
          key: "takt",
          label: "Takt time",
          value: "33.333333 min",
          now: "33.334 min",
        },
      ],
      hasChanged: true,
    })
  })
})
