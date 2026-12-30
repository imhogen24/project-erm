import type { Page } from "@playwright/test"

import { expect, test } from "./support/test"

const isDark = (page: Page) =>
  page.evaluate(() => document.documentElement.classList.contains("dark"))

async function lookOf(page: Page) {
  await page.goto("/sign-in")

  return (await isDark(page)) ? "dark" : "light"
}

// Academy opens dark for whoever never chose, so a test that means light has to have it
// stored, however it opens its page.
test("opens a page a test makes itself in the look it asks for", async ({
  browser,
}) => {
  const asked = await browser.newContext({ colorScheme: "light" })
  const silent = await browser.newContext()
  const dark = await browser.newContext({ colorScheme: "dark" })
  const alone = await browser.newPage()

  expect(await lookOf(await asked.newPage())).toBe("light")
  expect(await lookOf(await silent.newPage())).toBe("light")
  expect(await lookOf(await dark.newPage())).toBe("dark")
  expect(await lookOf(alone)).toBe("light")
})

test("opens the test's own page in light", async ({ page }) => {
  expect(await lookOf(page)).toBe("light")
})

test.describe("in dark", () => {
  test.use({ colorScheme: "dark" })

  test("opens the test's own page in dark", async ({ page }) => {
    expect(await lookOf(page)).toBe("dark")
  })
})
