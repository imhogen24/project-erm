import { describe, expect, it } from "vitest"

import { nothingChosen, readWorkChoices, workQuery } from "./work-choices"

const FIRST = { view: "List", show: "To do", whose: "Everyone" }

describe("the choices in the address of Work", () => {
  it("are the first of each without one, and with a wrong value", () => {
    expect(readWorkChoices({})).toEqual(FIRST)
    expect(
      readWorkChoices({ view: "List", show: "To do", whose: "constructor" })
    ).toEqual(FIRST)
  })

  it("are read back as they were written", () => {
    for (const choices of [
      { view: "List", show: "All", whose: "Mine" },
      { view: "List", show: "Finished", whose: "Everyone" },
      { view: "Cycles", show: "To do", whose: "Everyone" },
    ] as const) {
      expect(
        readWorkChoices(
          Object.fromEntries(new URLSearchParams(workQuery(choices)))
        )
      ).toEqual(choices)
    }
  })

  it("leave out the first options, and keep a cycle", () => {
    expect(workQuery({ view: "List", show: "To do" })).toBe("")
    expect(workQuery({ view: "Cycles" }, 1)).toBe("?view=cycles&cycle=1")
  })

  it("say what is not there", () => {
    expect(nothingChosen({ show: "To do", whose: "Everyone" })).toBe(
      "Nothing to do now"
    )
    expect(nothingChosen({ show: "Finished", whose: "Everyone" })).toBe(
      "Nothing finished yet"
    )
    expect(nothingChosen({ show: "Finished", whose: "Mine" })).toBe(
      "Nothing here is yours"
    )
  })
})
