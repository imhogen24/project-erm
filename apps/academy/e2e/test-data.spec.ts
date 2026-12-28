import { DOE_PLAN, PRE_TEST, RAW_TEST_DATA } from "@/lib/tool-id"

import { addPicture, keepScenes } from "./support/canvas"
import { recordOf, setAnswers, sidewaysScroll, signIn } from "./support/data"
import { makeTestData } from "./support/test-data"
import { expect, test, type Locator, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

// Each project is taken through its first phases before the test starts.
test.describe.configure({ timeout: 120_000 })

const CHECKS = "Pre-test equipment, calibration & safety checks"

const LOG = "DOE run data log"

const NOT_CLEARED = "Testing is not cleared. Finish P6.1 and P6.2 first."

const PHOTO = "Test rig & instrumentation photo"

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const row = (page: Page, name: string, id: string) =>
  table(page, name).getByRole("row").filter({ hasText: id })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const mean = (page: Page, item: string, run: string) =>
  table(page, "Measurements").getByLabel(`${item} Mean, ${run}`, {
    exact: true,
  })

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

// Opens a pick list and picks, with the keyboard alone.
async function pick(page: Page, at: Locator, option: string) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

const cleared = (page: Page, id: string) =>
  row(page, CHECKS, id).getByRole("combobox", { name: /^Cleared\?/ })

test("a measurement changes its worked-out values at once, and a run off its plan says so", async ({
  page,
}) => {
  const { project, leader } = await makeTestData()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, RAW_TEST_DATA))

  await expect(total(page, "Testing")).toHaveText("Cleared for testing")
  await expect(total(page, "Valid runs")).toHaveText("10 of 10")

  const worked = row(page, "Worked-out responses", "RUN-01")

  await expect(worked).toContainText("367.845")
  await expect(worked).toContainText("4.336")

  await mean(page, "VAR-02", "RUN-01").fill("12")
  await expect(worked).toContainText("392.668")
  await expect(worked).toContainText("4.062")

  const status = row(page, LOG, "RUN-01").getByRole("combobox", {
    name: /^Data Status/,
  })

  const off = page.getByText(
    "Initial Wet Mash Moisture is 43.1. A valid run needs 41.5 to 42.5."
  )

  await mean(page, "VAR-01", "RUN-01").fill("43.1")
  await expect(off.first()).toBeVisible()
  await expect(status).toHaveAttribute("aria-invalid", "true")
  await mean(page, "VAR-01", "RUN-01").fill("42.1")
  await expect(off).toHaveCount(0)

  // An excluded run leaves the averages, and needs only its reason.
  await mean(page, "VAR-01", "RUN-01").fill("43.1")
  await pick(page, status, "Excluded")
  await expect(off).toHaveCount(0)
  await expect(total(page, "Valid runs")).toHaveText("9 of 10")
  await expect(total(page, "Excluded")).toHaveText("1")

  const why = row(page, LOG, "RUN-01").getByRole("textbox", { name: /^Why/ })

  await expect(why).toHaveAttribute("aria-invalid", "true")
  await why.fill("The press cake was too wet")
  await expect(why).not.toHaveAttribute("aria-invalid", "true")
  await keeps(project.id, RAW_TEST_DATA, /too wet/)

  await page.reload()
  await expect(total(page, "Excluded")).toHaveText("1")
  await expect(mean(page, "VAR-01", "RUN-01")).toHaveValue("43.1")
})

test("a check on hold locks the test data, also in a window that was open, until it is cleared again", async ({
  page,
}) => {
  const { project, leader } = await makeTestData()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, RAW_TEST_DATA))
  await expect(total(page, "Testing")).toHaveText("Cleared for testing")

  const other = await page.context().newPage()

  await other.goto(toolOf(project, PRE_TEST))
  await expect(total(other, "Checks cleared")).toHaveText("5 of 5")
  await expect(total(other, "Highest relative uncertainty")).toHaveText("3.24%")
  await pick(other, cleared(other, "PRE-03"), "No")
  await expect(total(other, "Testing")).toHaveText("Hold test execution")
  await keeps(project.id, PRE_TEST, /"cleared":"No"/)

  const typed = mean(page, "VAR-02", "RUN-01")

  await typed.fill("12")
  await expect(page.getByText(NOT_CLEARED)).toBeVisible()
  await typed.fill("14.8")
  await expect(page.getByText(NOT_CLEARED)).toHaveCount(0)
  await keeps(project.id, RAW_TEST_DATA, /^(?!.*"RUN-01":\{"value":12\})/)

  await page.reload()
  await expect(total(page, "Testing")).toHaveText(
    "Hold test execution. Not cleared: PRE-03."
  )
  await expect(typed).toHaveCount(0)
  await expect(row(page, "Measurements", "RUN-01")).toContainText("14.8")
  await expect(row(page, LOG, "RUN-01")).toContainText("Valid")
  // As the cells read before the lock, never as they are stored.
  await expect(row(page, LOG, "RUN-01")).toContainText("16 Dec 2026")
  await expect(row(page, LOG, "RUN-01")).toContainText("09:00 AM")
  await expect(
    page.locator("main").getByRole("textbox").and(page.locator(":enabled"))
  ).toHaveCount(await page.getByRole("textbox", { name: /comment/i }).count())

  await pick(other, cleared(other, "PRE-03"), "Yes")
  await keeps(project.id, PRE_TEST, /^(?!.*"cleared":"No")/)
  await page.reload()
  await typed.fill("14.7")
  await keeps(project.id, RAW_TEST_DATA, /"RUN-01":\{"value":14\.7\}/)
})

test("a run with test data cannot be taken off the plan", async ({ page }) => {
  const { project, leader } = await makeTestData()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, DOE_PLAN))
  await page.getByRole("button", { name: "Remove RUN-03", exact: true }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /^Remove/ })
    .click()
  await expect(
    page.getByText(
      "RUN-03 has test data. Keep it, and mark it Excluded on P6.3."
    )
  ).toBeVisible()
  await page.reload()
  await expect(row(page, "DOE run plan", "RUN-03")).toBeVisible()
})

test("a photo of the rig is added, kept and opened again", async ({ page }) => {
  const { project, leader } = await makeTestData()

  await setAnswers(project.id, PRE_TEST, { rigPhoto: null })
  await standInForUploadThing(page, leader.id, project.id)

  const { pictures } = await keepScenes(page)

  await signIn(page, leader.email)
  await page.goto(`${project.path}/phases/04F`)
  await expect(row(page, "Screens", "Pre-Test & Uncertainty")).toContainText(
    "1 answer"
  )
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  await page.goto(toolOf(project, PRE_TEST))
  await page.getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog", { name: PHOTO })

  await addPicture(page, dialog)
  await keeps(project.id, PRE_TEST, /"rigPhoto":\{/)
  await expect.poll(pictures).toBe(1)

  await page.reload()
  await page.getByRole("button", { name: `Edit ${PHOTO}` }).click()
  await addPicture(page, dialog, 500)
  await expect.poll(pictures).toBe(2)
})

test("the supervisor only reads both screens, and a stricter limit names what is over", async ({
  page,
}) => {
  const { project, supervisor } = await makeTestData()

  await signIn(page, supervisor.email)

  for (const [toolId, name] of [
    [PRE_TEST, CHECKS],
    [RAW_TEST_DATA, LOG],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(table(page, name)).toBeVisible()
    await expect(
      table(page, name).getByRole("textbox").and(page.locator(":enabled"))
    ).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  }

  await page.goto(`${project.path}/limits`)
  await page
    .getByRole("button", { name: "Change maximum relative uncertainty" })
    .click()

  const dialog = page.getByRole("dialog")

  await dialog.getByLabel(/^Value/).fill("3")
  await dialog.getByLabel(/^Why/).fill("The energy result needs it.")
  await dialog.getByRole("button", { name: /^(Change|Save)/ }).click()
  await expect(dialog).toHaveCount(0)
  await page.goto(`${project.path}/phases/04F`)
  await expect(row(page, "Checks", "CHK-04")).toContainText("Over 3%: UNC-05.")
})

for (const colorScheme of ["light", "dark"] as const) {
  test(`both screens fit a phone in ${colorScheme}`, async ({ page }) => {
    const { project, leader } = await makeTestData()

    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 375, height: 812 })
    await signIn(page, leader.email)

    for (const toolId of [PRE_TEST, RAW_TEST_DATA]) {
      await page.goto(toolOf(project, toolId))
      await expect(total(page, "Testing")).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }

    // One measurement at a time, each run a card.
    const heat = page.getByRole("button", { name: /VAR-04/ })

    const shown = (item: string) =>
      page
        .getByLabel(`${item} Mean, RUN-01`, { exact: true })
        .and(page.locator(":visible"))

    await expect(shown("VAR-01")).toHaveValue("42.1")
    await heat.click()
    await expect(shown("VAR-04")).toHaveValue("1595")
    await expect(shown("VAR-01")).toHaveCount(0)
  })
}
