import { describe, expect, it } from "vitest"

import { matching, tidy } from "./search-options"

const oak = {
  value: "OAK — Quercus robur",
  label: "Quercus robur",
  mark: "OAK",
}

const acai = { value: "Açaí palm", label: "Açaí palm" }

const search = (text: string) => matching([oak, acai], text)

describe("searching a pick list", () => {
  it.each([
    ["nothing typed", "", [oak, acai]],
    ["part of a name", "quer", [oak]],
    ["the mark", "oak", [oak]],
    ["words in any order", "robur  OAK", [oak]],
    ["no accents", "acai", [acai]],
    ["something not listed", "birch", []],
    ["one word that fits and one that does not", "oak birch", []],
  ])("by %s", (_name, text, found) => {
    expect(search(text).found).toEqual(found)
  })

  // Neither its mark nor its label is part of its value.
  it.each(["MIT", "boston", "Massachusetts", "mit boston"])(
    "finds an option by its value, label and mark, as %s",
    (text) => {
      const mit = {
        value: "Massachusetts Institute of Technology",
        label: "Boston",
        mark: "MIT",
      }

      expect(matching([oak, mit], text).found).toEqual([mit])
    }
  )

  it("knows an option written out, so it is not offered twice", () => {
    for (const text of ["oak", " quercus ROBUR", oak.value, "Acai Palm"]) {
      expect(search(text).exact).toBe(true)
    }

    expect(search("quercus").exact).toBe(false)
  })

  it("keeps a typed name with single spaces", () => {
    expect(tidy("  Silver   birch ")).toBe("Silver birch")
  })
})
