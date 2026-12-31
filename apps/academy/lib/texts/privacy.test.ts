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

it("speaks of quotes only while they can be published", () => {
  expect(textOf(false)).not.toMatch(/quote/i)
  expect(textOf(true)).toContain("whether you allow a quote")
  expect(textOf(true)).toContain("your role and institution, never your name")
  expect(textOf(true)).toContain(
    "take your permission back on the page Feedback at any time"
  )
})
