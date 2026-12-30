import { makeFeasibilityReview, sidewaysScroll, signIn } from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const REASON = "The heater alone costs more than the whole budget."

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const row = (page: Page, table: string, text: string) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ hasText: text })

// It may follow a link, and the page it leads to is slow under load.
const state = (page: Page, name: string) =>
  expect(page.getByRole("main").locator("#phase-state")).toHaveText(name, {
    timeout: 30_000,
  })

test("the supervisor opens only the thesis, with the keyboard alone, and the team reads why", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeFeasibilityReview(
    "Insufficient Evidence to Conclude"
  )

  await signIn(page, supervisor.email)
  await page.goto("/reviews")
  await expect(row(page, "Waiting for you", project.title)).toContainText(
    "Not enough evidence"
  )
  await page.goto(`${project.path}/phases/04E`)
  await expect(box(page, "Result")).toContainText("Not enough evidence")
  await expect(button(page, "Approve")).toBeVisible()

  await button(page, "Open thesis only").focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText(
    "Open only the thesis after P5 Feasibility?"
  )

  const send = dialog(page).getByRole("button", { name: "Open thesis" })
  const budget = dialog(page).getByRole("checkbox", { name: "Budget" })
  const why = dialog(page).getByLabel("Why, sent to the team")

  await send.press("Enter")
  await expect(dialog(page)).toContainText("Say what has run out.")
  await expect(dialog(page)).toContainText("Say why, so the team knows.")
  await expect(budget).toHaveAttribute("aria-invalid", "true")
  await expect(why).toHaveAttribute("aria-invalid", "true")
  await expect(
    dialog(page).getByRole("checkbox", { name: "Time" })
  ).toBeFocused()
  // The form gives the first mistake the focus once more, in a timer of its own. The
  // keys wait for it, which a test under load can otherwise overtake.
  await page.evaluate(() => new Promise((done) => setTimeout(done)))

  // Each message goes as soon as it is right.
  await page.keyboard.press("Tab")
  await page.keyboard.press("Space")
  await expect(budget).toBeChecked()
  await expect(dialog(page)).not.toContainText("Say what has run out.")
  await expect(dialog(page)).toContainText("Say why, so the team knows.")
  await page.keyboard.press("Tab")
  await expect(why).toBeFocused()
  await page.keyboard.type(REASON)
  await expect(dialog(page)).not.toContainText("Say why, so the team knows.")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
  await expect(row(page, "Decided", project.title)).toContainText("Thesis only")

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await expect(theirs.getByText("P8 Open")).toBeVisible()
  await theirs.locator('[data-testid="notification-bell"]:visible').click()
  await expect(theirs.getByText(REASON)).toBeVisible()
  await theirs
    .getByText("P5 is approved for the thesis only. P8 is open")
    .click()
  await state(theirs, "Approved, thesis only")

  for (const text of ["Thesis only", "Budget", REASON, "Blocked"]) {
    await expect(box(theirs, "Result")).toContainText(text)
  }

  await theirs.goto(project.path)
  await expect(theirs.getByText("Thesis only", { exact: true })).toBeVisible()
  await expect(row(theirs, "Phases", "P6 Experiments")).toContainText("Skipped")
  await expect(row(theirs, "Phases", "P7 Proof of concept")).toContainText(
    "Skipped"
  )
  await expect(row(theirs, "Phases", "P8 Thesis and closing")).toContainText(
    "Open"
  )

  await theirs.goto(`${project.path}/phases/04F`)
  await state(theirs, "Skipped")

  for (const name of ["Checks", "Release list", "Sign-off", "Screens"]) {
    await expect(box(theirs, name)).toHaveCount(0)
  }

  await box(theirs, "Skipped")
    .getByRole("link", { name: "P5 Feasibility" })
    .click()
  await state(theirs, "Approved, thesis only")
  await context.close()
})

test("an idea that is not feasible has no Approve, and an ordinary one no third button", async ({
  page,
}) => {
  test.slow()

  const bad = await makeFeasibilityReview("Not Currently Feasible")

  await signIn(page, bad.supervisor.email)
  await page.goto(`${bad.project.path}/phases/04E`)
  await expect(button(page, "Send back")).toBeVisible()
  await expect(button(page, "Approve")).toHaveCount(0)
  await button(page, "Open thesis only").click()
  await expect(dialog(page).getByRole("checkbox")).toHaveCount(0)

  const good = await makeFeasibilityReview("Feasible")

  await page.context().clearCookies()
  await signIn(page, good.supervisor.email)
  await page.goto(`${good.project.path}/phases/04E`)
  await expect(button(page, "Approve")).toBeVisible()
  await expect(button(page, "Open thesis only")).toHaveCount(0)
  await expect(box(page, "Result")).toHaveCount(0)
})

test("on a phone nothing scrolls sideways, in light and dark", async ({
  page,
}) => {
  test.slow()

  const { project, supervisor } = await makeFeasibilityReview(
    "Insufficient Evidence to Conclude"
  )

  await page.setViewportSize(PHONE)
  await signIn(page, supervisor.email)

  const look = async (paths: string[]) => {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })

      for (const path of paths) {
        await page.goto(path)
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        expect(await sidewaysScroll(page)).toBe(0)
      }
    }
  }

  const phase = `${project.path}/phases/04E`

  await look([phase, "/reviews"])

  // A sheet at 768px is no wider than on a phone, and holds the three buttons.
  await page.setViewportSize({ width: 768, height: 1024 })
  await look([phase])
  await expect(button(page, "Approve")).toBeInViewport({ ratio: 1 })
  await page.setViewportSize(PHONE)

  await page.goto(phase)
  await button(page, "Open thesis only").click()
  await dialog(page).getByRole("checkbox", { name: "Time" }).click()
  await dialog(page).getByLabel("Why, sent to the team").fill("x".repeat(500))
  expect(await sidewaysScroll(page)).toBe(0)
  await dialog(page).getByRole("button", { name: "Open thesis" }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
  await look([phase, `${project.path}/phases/04F`, project.path])
})
