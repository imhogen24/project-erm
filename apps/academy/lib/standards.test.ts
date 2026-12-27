import { describe, expect, it } from "vitest"

import {
  findStandards,
  isPlaceholder,
  paragraphsOf,
  standards,
  type Show,
  type Standard,
} from "./standards"

const find = (search: string, show: Show = "All") =>
  findStandards(standards, search, show).map(({ code, name }) => code ?? name)

const written: Standard = {
  key: "belt-guard",
  kind: "method",
  name: "Belt guard check",
  usedFor: "Guards",
  text: "Measure the gap.\nWrite it down.\n\n  \n\nThen look at the <b>réach</b>.\n",
}

describe("searching the standards and methods", () => {
  it.each([
    ["iso 12100", ["ISO 12100"]],
    ["ISO12100", ["ISO 12100"]],
    ["12100 iso", ["ISO 12100"]],
    ["iso129", ["ISO 129-1"]],
    ["v&v 10", ["ASME V&V 10"]],
    ["guards", ["ISO 12100"]],
    ["hazop", ["IEC 61882"]],
    ["oee", ["ISO 22400", "OEE"]],
    [
      "matrix",
      ["Morphological matrix", "Believe matrix", "Weighted Pugh matrix"],
    ],
    ["matrix weighted", ["Weighted Pugh matrix"]],
    ["Válue  stream", ["VSM"]],
    ["zzz", []],
    // A word with no letter or digit is ignored.
    ["mass & balance", ["MEB"]],
    // Every word must be there, not only one.
    ["iso zzz", []],
  ])("finds the right entries for %j", (search, found) => {
    expect(find(search)).toEqual(found)
  })

  it.each(["", "   "])("finds all 31 for %j", (search) => {
    expect(find(search)).toHaveLength(31)
    expect(find(search, "Standards")).toHaveLength(17)
    expect(find(search, "Methods")).toHaveLength(14)
  })

  it("finds the 12 ISO standards for iso", () => {
    const found = findStandards(standards, "iso", "All")

    expect(found).toHaveLength(12)
    expect(found.every(({ kind }) => kind === "standard")).toBe(true)
  })

  it("narrows by kind", () => {
    expect(find("matrix", "Standards")).toEqual([])
    expect(find("oee", "Methods")).toEqual(["OEE"])
  })

  it("keeps the order of the entries it is given", () => {
    const turned = standards.toReversed()

    expect(findStandards(turned, "", "All")).toEqual(turned)
  })

  it("looks in the text, whatever its accents", () => {
    expect(findStandards([...standards, written], "reach", "All")).toEqual([
      written,
    ])
  })
})

describe("the list", () => {
  it("has no key twice", () => {
    const keys = standards.map(({ key }) => key)

    expect(new Set(keys).size).toBe(keys.length)
  })

  it("marks an entry as Placeholder exactly while it has no text", () => {
    expect(isPlaceholder({})).toBe(true)
    expect(isPlaceholder({ text: " \n" })).toBe(true)
    expect(isPlaceholder(written)).toBe(false)
  })

  it("splits a text into paragraphs at its empty lines", () => {
    expect(paragraphsOf(written)).toEqual([
      "Measure the gap.\nWrite it down.",
      "Then look at the <b>réach</b>.",
    ])
  })
})
