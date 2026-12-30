import { expect, type Page } from "./test"

type Choice = "PDF" | "Excel" | "Data (JSON)"

// The one button for every file of a screen.
export const exportButton = (page: Page) =>
  page.getByRole("button", { name: "Export", exact: true })

// Downloads one of its files, with the keyboard alone.
export async function exportWithKeys(page: Page, choice: Choice) {
  const started = page.waitForEvent("download")

  await exportButton(page).focus()
  await page.keyboard.press("Enter")

  // The first is marked as the menu opens, and the arrows lead on.
  for (const name of ["PDF", "Excel", "Data (JSON)"]) {
    await expect(
      page.getByRole("menuitem", { name, exact: true })
    ).toBeFocused()

    if (name === choice) {
      break
    }

    await page.keyboard.press("ArrowDown")
  }

  await page.keyboard.press("Enter")

  return started
}

export async function exportFile(page: Page, choice: Choice) {
  await exportButton(page).click()
  await page.getByRole("menuitem", { name: choice, exact: true }).click()
}
