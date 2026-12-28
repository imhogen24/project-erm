import { describe, expect, it } from "vitest"

import {
  limitFieldsOf,
  limitOf,
  limitsOfRoute,
  withUnit,
  type LimitKey,
} from "./project-limits"

const told = (key: LimitKey, value: string) =>
  limitFieldsOf(key).safeParse({ value, reason: "Agreed" }).error?.issues[0]
    ?.message

describe("the limits of Improving a process", () => {
  it("are its targets, its least numbers and what its simulation must reach", () => {
    expect(
      limitsOfRoute("AC-PR-A").map((limit) => [
        limit.name,
        limit.rule,
        limit.startsOn,
      ])
    ).toEqual([
      ["Target PCE", "at_least", 35],
      ["Minimum process steps", "at_least", 8],
      ["Target OEE", "at_least", 65],
      ["Minimum workstations", "at_least", 5],
      ["Minimum maintenance clearance", "at_least", 1.2],
      ["Simulation error limit", "at_most", 5],
      ["Target throughput", "at_least", null],
      ["Minimum TWI steps", "at_least", 8],
      ["Minimum walkthrough reviews", "at_least", 1],
    ])
    expect(withUnit(limitOf("target_pce"), 35)).toBe("35%")
    expect(withUnit(limitOf("min_process_steps"), 8)).toBe("8")
  })

  it.each<[LimitKey, string]>([
    ["target_pce", "1"],
    ["target_pce", "35.5"],
    ["target_pce", "100"],
    ["min_process_steps", "1"],
    ["min_process_steps", "50"],
    ["target_oee", "1"],
    ["target_oee", "25"],
    ["target_oee", "100"],
    ["min_workstations", "1"],
    ["min_workstations", "50"],
  ])("%s takes %s", (key, value) => {
    expect(told(key, value)).toBeUndefined()
  })

  it.each(["", "0", "0.9", "100.5", "120", "-5", "abc"])(
    "the target PCE refuses %j",
    (value) => {
      expect(told("target_pce", value)).toBe("Enter a number from 1 to 100.")
    }
  )

  it.each(["", "0", "8.5", "51", "-5", "abc"])(
    "the least number of steps refuses %j",
    (value) => {
      expect(told("min_process_steps", value)).toBe(
        "Enter a whole number from 1 to 50."
      )
    }
  )

  it.each(["", "0", "0.9", "101", "-5", "abc"])(
    "the target OEE refuses %j",
    (value) => {
      expect(told("target_oee", value)).toBe("Enter a number from 1 to 100.")
    }
  )

  it.each(["", "0", "5.5", "51"])(
    "the least number of stations refuses %j",
    (value) => {
      expect(told("min_workstations", value)).toBe(
        "Enter a whole number from 1 to 50."
      )
    }
  )
})
