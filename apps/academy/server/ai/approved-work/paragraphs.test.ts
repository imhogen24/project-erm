import { describe, expect, it } from "vitest"

import { sourcedParagraphs, sourcesOf } from "./paragraphs"
import type { ApprovedRow } from "./rows"

const row = (
  screen: string,
  label: string,
  at: ApprovedRow["at"],
  value = "The drum turned"
): ApprovedRow => ({ screen, label, at, cells: [{ label: "Text", value }] })

const one = row("P6.3", "TST-01", [6, 2, 0], "94.2")

const two = row("P6.3", "TST-02", [6, 2, 1], "168")

const spec = row("P1.6", "DS-001", [1, 5, 0], "150")

const other = row("P1.6", "DS-022", [1, 5, 21], "92")

const problem = row("P1.1", "Problem Statement", [1, 0, 0])

const rowByKey = new Map([
  ["R1", one],
  ["R2", two],
  ["R3", spec],
  ["R4", other],
  ["R5", problem],
])

const check = (text: string, ...sources: string[]) =>
  sourcedParagraphs([{ text, sources }], rowByKey).map((each) => each.text)

describe("the sources the app writes", () => {
  it("go by screen, the latest first, and in the order of the rows, once", () => {
    expect(sourcesOf([other, two, spec, one, two])).toBe(
      "P6.3 TST-01, TST-02; P1.6 DS-001, DS-022"
    )
    expect(check("The drum turned.", "R4", "R2", "R3", "R1", "R1")).toEqual([
      "The drum turned. (P6.3 TST-01, TST-02; P1.6 DS-001, DS-022)",
    ])
  })

  it.each([
    ["The drum turned (P6.3 TST-01)."],
    ["The drum turned (P6.3 TST-01, TST-02; P1.6 DS-099)."],
    ["The drum turned (P1.1 Problem Statement)."],
  ])("take the place of the AI's own: %s", (text) => {
    expect(check(text, "R1")).toEqual(["The drum turned. (P6.3 TST-01)"])
  })

  it("leave other brackets alone", () => {
    expect(check("The drum (a steel one) turned.", "R1")).toEqual([
      "The drum (a steel one) turned. (P6.3 TST-01)",
    ])
  })
})

describe("a paragraph", () => {
  it.each([
    ["names a key that was not sent beside one that was", ["R99", "R1"], 1],
    ["names only a key that was not sent", ["R99"], 0],
    ["names no source", [], 0],
  ])("that %s", (_name, sources, left) => {
    expect(check("The drum turned.", ...sources)).toHaveLength(left)
  })

  it.each([
    ["94.2 was measured.", 1],
    ["94 was measured.", 0],
    ["TST-01 passed.", 1],
    ["P6.3 passed.", 1],
    ["DS-099 passed.", 0],
    ["R1 passed.", 0],
    ["94.\u200B2 was measured.", 1],
  ])("rests on the row, its name too: %s", (text, left) => {
    expect(check(text, "R1")).toHaveLength(left)
  })

  it("is dropped when nothing but its own sources is left", () => {
    expect(check("(P6.3 TST-01)", "R1")).toEqual([])
  })

  it("is one line", () => {
    expect(check("The drum\n\nturned.\u0000", "R1")).toEqual([
      "The drum turned. (P6.3 TST-01)",
    ])
  })
})
