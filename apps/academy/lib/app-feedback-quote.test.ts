import { describe, expect, it } from "vitest"

import { besideQuote, quoteFields, quoteFrom } from "./app-feedback-quote"

const TEXT = "The checks showed us two missing loads. We fixed them."

describe("a quote", () => {
  it.each([
    [
      TEXT,
      "The checks showed us two missing loads.",
      "The checks showed us two missing loads.…",
    ],
    [TEXT, "We fixed them.", "…We fixed them."],
    [TEXT, "two missing loads", "…two missing loads…"],
    [TEXT, `  ${TEXT} `, TEXT],
    ["One\n\nline   more", "One line\nmore", "One line more"],
    // The first place is inside a word, the second is not.
    ["Reloads and loads", "loads", "…loads"],
    ["It has 2.5 kg.", "2.5 kg", "…2.5 kg…"],
  ])("from %j, %j is shown as %j", (text, quote, shown) => {
    expect(quoteFrom(text, quote)).toBe(shown)
  })

  it.each([
    [TEXT, "The checks found two missing loads."],
    [TEXT, "he checks showed us"],
    [TEXT, "The checks showed us two missing load"],
    [TEXT, "the checks"],
    [TEXT, "…We fixed them."],
    [TEXT, " "],
    ["It has 2.5 kg.", "5 kg"],
    ["It has 2.5 kg.", "It has 2"],
    ["We don't like it", "We don"],
    ["A load-bearing part", "bearing part"],
    ["Ɛyɛ papa", "yɛ papa"],
  ])("from %j, %j is refused", (text, quote) => {
    expect(quoteFrom(text, quote)).toBeUndefined()
  })

  it("has at most 600 characters, and must be filled in", () => {
    const text = `${"a".repeat(600)} b`

    const wrong = (quote: string) =>
      quoteFields(text).safeParse({ quote }).error?.issues[0]?.message

    expect(wrong("a".repeat(600))).toBeUndefined()
    expect(wrong(text)).toBe("Use at most 600 characters.")
    expect(wrong("  ")).toBe("Write the quote.")
  })
})

it("has the role, the institution and the part beside it, and leaves out what is not known", () => {
  const mechanical =
    "Mechanical at KNUST — Kwame Nkrumah Univ. of Science & Tech"

  expect(
    besideQuote({
      role: "student",
      institution: mechanical,
      part: "product_design",
    })
  ).toBe(`Student, ${mechanical} · Product design`)
  expect(
    besideQuote({ role: "student", institution: null, part: "getting_started" })
  ).toBe("Student")
})
