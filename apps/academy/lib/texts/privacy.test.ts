import { expect, it } from "vitest"

import { privacyPage } from "./privacy"

const textOf = (hasQuotes: boolean) =>
  JSON.stringify(privacyPage({ asksAi: false, hasQuotes }))

it("says what is kept of feedback and who reads it", () => {
  for (const hasQuotes of [true, false]) {
    expect(textOf(hasQuotes)).toMatch(
      /How you rate Academy, what you write about it, the screenshot you add/
    )
    expect(textOf(hasQuotes)).toContain("The staff of IMHOGEN LTD read it.")
  }
})

it("names the open and pinned pages", () => {
  expect(textOf(true)).toContain("Your open and pinned pages")
  expect(textOf(true)).toContain(
    "Which screens and minutes you have open in a project, when you opened and last looked at them, and the pages you pinned to your menu. Only you see them in Academy."
  )
})

it("speaks of quotes only while they can be published", () => {
  expect(textOf(false)).not.toMatch(/quote/i)
  expect(textOf(true)).toContain("whether you allow a quote")
  expect(textOf(true)).toContain("your role and institution, never your name")
  expect(textOf(true)).toContain(
    "take your permission back on the page Feedback at any time"
  )
})

it("speaks of quotes now, and of the counting of answers about the questions page", () => {
  const text = JSON.stringify(privacyPage({ asksAi: false }))

  expect(text).toContain("A quote on the Academy website shows your words")
  expect(text).toContain(
    "Academy counts the answer without knowing who gave it"
  )
  expect(text).toContain(
    "a code made from your network address for about a day, never the address itself"
  )
})
