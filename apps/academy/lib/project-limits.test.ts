import { describe, expect, it } from "vitest"

import {
  limitFieldsOf,
  limitOf,
  limitsOfRoute,
  withUnit,
  type LimitKey,
} from "./project-limits"

const told = (key: LimitKey, value: string) =>
  limitFieldsOf(limitOf(key)).safeParse({ value, reason: "Agreed" }).error
    ?.issues[0]?.message

describe("the limits of Improving a process", () => {
  it("are the target PCE and the least number of steps", () => {
    expect(
      limitsOfRoute("AC-PR-A").map((limit) => [
        limit.name,
        limit.rule,
        limit.startsOn,
      ])
    ).toEqual([
      ["Target PCE", "at_least", 35],
      ["Minimum process steps", "at_least", 8],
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
})
