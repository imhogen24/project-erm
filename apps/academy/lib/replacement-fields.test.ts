import { describe, expect, it } from "vitest"

import { reasonOptions } from "@/components/projects/pick-field"

import { givenReasons, lastChosenText, teamReasons } from "./replacement-fields"

const labels = (options: { label: string }[]) =>
  options.map(({ label }) => label)

describe("the reasons to replace a supervisor", () => {
  it("are listed for the team with silence first, and for the contact last", () => {
    expect(labels(reasonOptions(true, teamReasons))).toEqual([
      "Does not answer",
      "Has left",
      "Asked to stop",
    ])
    expect(labels(reasonOptions(true))).toEqual([
      "Has left",
      "Asked to stop",
      "Does not answer",
    ])
  })

  it("are the same for both", () => {
    expect([...teamReasons].toSorted()).toEqual([...givenReasons].toSorted())
  })
})

describe("why somebody must be chosen again", () => {
  it.each([
    ["declined", "Dr. K. Mensah-Bonsu declined"],
    ["refused", "Dr. K. Mensah-Bonsu can no longer supervise"],
    ["unanswered", "No answer from Dr. K. Mensah-Bonsu"],
  ] as const)("%s reads %s", (kind, text) => {
    expect(lastChosenText({ kind, name: "Dr. K. Mensah-Bonsu" })).toBe(text)
  })
})
