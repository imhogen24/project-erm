import { describe, expect, it } from "vitest"

import { mentionedIn, mentionParts, openMention } from "./mentions"

const people = [
  "Esi Mansah",
  "Abena Darkoa",
  "Dr. K. Mensah-Bonsu",
  "Ama Owusu",
  "Ama Owusu Sarpong",
  "Zoé Adjei",
].map((name) => ({ name }))

const names = (text: string) =>
  mentionedIn(text, people).map(({ name }) => name)

describe("mentionedIn", () => {
  it.each([
    ["@Esi Mansah can you check this?", ["Esi Mansah"]],
    ["(@esi mansah)", ["Esi Mansah"]],
    ["@Esi Mansah, and again @Esi Mansah", ["Esi Mansah"]],
    ["see\n@ESI MANSAH", ["Esi Mansah"]],
    ["@Dr. K. Mensah-Bonsu.", ["Dr. K. Mensah-Bonsu"]],
    ["@Esi Mansah@Abena Darkoa", ["Esi Mansah"]],
    ["@Esi", []],
    ["@Esi Mansah-Boateng, who is not on the project", []],
    ["@Esi Mansah2", []],
    ["@Esi Mansahs", []],
    ["mail x@Esi Mansah", []],
    ["mail 7@Esi Mansah", []],
    ["Esi Mansah", []],
    // Any letter counts as one, not only those of English.
    ["é@Esi Mansah", []],
    ["@Esi Mansahé", []],
    // The dots of a name are dots.
    ["@Drx K. Mensah-Bonsu", []],
    // The longest name that fits.
    ["@Ama Owusu Sarpong", ["Ama Owusu Sarpong"]],
    ["@Ama Owusu Sarpongs", ["Ama Owusu"]],
    ["@Ama Owusu and more", ["Ama Owusu"]],
    // The same letter, stored as two.
    ["@Zoe\u0301 Adjei", ["Zoé Adjei"]],
  ])("%s", (text, mentioned) => {
    expect(names(text)).toEqual(mentioned)
  })

  it("finds both of two people of one name", () => {
    const two = [
      { id: 1, name: "Esi Mansah" },
      { id: 2, name: "Esi Mansah" },
    ]

    expect(mentionedIn("@Esi Mansah", two)).toEqual(two)
  })

  it("finds nobody among nobody", () => {
    expect(mentionedIn("@Esi Mansah", [])).toEqual([])
  })
})

describe("mentionParts", () => {
  it("cuts the text where it mentions somebody, as it was typed", () => {
    expect(
      mentionParts("Ask @esi mansah, not x@Esi Mansah.", ["Esi Mansah"])
    ).toEqual([
      { text: "Ask ", isMention: false },
      { text: "@esi mansah", isMention: true },
      { text: ", not x@Esi Mansah.", isMention: false },
    ])
  })

  it("leaves a text without mentions whole", () => {
    expect(mentionParts("@Esi Mansah", [])).toEqual([
      { text: "@Esi Mansah", isMention: false },
    ])
  })
})

describe("openMention", () => {
  it.each([
    ["@", { at: 0, typed: "" }],
    ["Ask @ab", { at: 4, typed: "ab" }],
    ["Ask\n@Abena D", { at: 4, typed: "Abena D" }],
    ["mail x@ab", undefined],
    ["(@ab", undefined],
    ["@ ab", undefined],
    ["@ab\nnext", undefined],
    ["no sign", undefined],
  ])("%j", (text, open) => {
    expect(openMention(text, text.length)).toEqual(open)
  })

  it("reads only up to the caret", () => {
    expect(openMention("@ab is here", 3)).toEqual({ at: 0, typed: "ab" })
    expect(openMention("now @ab", 2)).toBeUndefined()
  })
})
