import { describe, expect, it } from "vitest"

import { listedTags, notTagsIn, tagOf, tagsIn } from "@/lib/instrument-tags"

const numbered = (from: number, count: number) =>
  Array.from(
    { length: count },
    (_, index) => `HS-${String(from + index).padStart(3, "0")}`
  )

describe("the tags in a text", () => {
  it.each<[string, string[]]>([
    ["TT-701 > 165 °C OR Blower VFD fault", ["TT-701"]],
    ["IT-201/401 >15.5 A trip + TT-401 >75 °C", ["IT-201", "IT-401", "TT-401"]],
    ["PT-101/FT-101 low alarm", ["PT-101", "FT-101"]],
    ["HS-001..004", ["HS-001", "HS-002", "HS-003", "HS-004"]],
    ["Any field E-Stop (HS-001..004) pressed", numbered(1, 4)],
    ["purge INT-01, EQ-07, PRV @ 220 bar", []],
    // The app's own IDs, however many digits they have.
    ["CTL-101 INT-101 INS-101 PID-101 EQ-101 UOP-101 HAZ-101 SIS-101..104", []],
    // One to five letters, three or four digits, one more letter at most.
    ["T-101 ABCDE-1234B", ["T-101", "ABCDE-1234B"]],
    ["ABCDEF-101 PT-10 PT-10123 PT-101AB", []],
    ["1PT-101 X-PT-101 PT-101-2 aPT-101", []],
    ["PT-101. (FT-101), TT-701!", ["PT-101", "FT-101", "TT-701"]],
    // Each once, and only capitals.
    ["PT-101 pt-102 PT-101", ["PT-101"]],
    // A range goes up and has fifty tags at most.
    ["HS-001..050", numbered(1, 50)],
    ["HS-001..051", ["HS-001"]],
    ["HS-004..001", ["HS-004"]],
    ["HS-004..004", ["HS-004"]],
    ["HS-098..101", numbered(98, 4)],
    ["", []],
  ])("%s", (text, tags) => {
    expect(tagsIn(text)).toEqual(tags)
  })
})

describe("the tag of a cell", () => {
  it("is one tag alone, in capitals", () => {
    expect(tagOf(" tt-701a ")).toBe("TT-701A")

    for (const text of ["", "TT", "TT-701 TT-702", "TT-701/702", "EQ-701"]) {
      expect(tagOf(text)).toBeUndefined()
    }
  })
})

describe("the list of a sheet", () => {
  it("counts small letters, between commas, spaces and new lines", () => {
    expect(listedTags("pt-501, WT-501\ntt-701 HS-001..003")).toEqual([
      "PT-501",
      "WT-501",
      "TT-701",
      "HS-001",
      "HS-002",
      "HS-003",
    ])
  })

  it("names what is no tag, as it was typed", () => {
    expect(
      notTagsIn("PT-501, wt-501\nHS-001..004 IT-201/401 PT-1/FT-101")
    ).toEqual(["PT-1/FT-101"])
    expect(
      notTagsIn("Pump, PT-101; EQ-07 HS-004..001 PT-101/FT-101 / PT-101x2")
    ).toEqual(["Pump", "EQ-07", "HS-004..001", "/", "PT-101x2"])
    expect(notTagsIn("")).toEqual([])
  })
})
