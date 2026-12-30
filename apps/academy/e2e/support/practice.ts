import { expect, type Page } from "@playwright/test"

type Answer = "Pay" | "Fail" | "Leave it"

// Presses a button of the practice payment that a press on the page before leads to. That is
// a whole new page, and one that React has not hydrated yet drops the press: the wait of
// page.goto (./test.ts) does not know of it.
export async function practise(page: Page, answer: Answer) {
  await expect(
    page.getByRole("heading", { name: "Practice payment" })
  ).toBeVisible({ timeout: 30_000 })
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" })
  await page.getByRole("button", { name: answer, exact: true }).click()
}
