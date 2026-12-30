import { sidewaysScroll, signIn } from "./support/data"
import { makeFailedTest, NEXT, WHY } from "./support/failed-tests"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const REASON = "The semester ends. Write it up."

const ASK = "Submit for a thesis-only pass"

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

const state = (page: Page, name: string) =>
  expect(page.getByRole("main").locator("#phase-state")).toHaveText(name, {
    timeout: 30_000,
  })

test("a student explains the failed tests, signs and asks for the pass, with the keyboard alone", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeFailedTest({ isExplained: false })

  await signIn(page, leader.email)
  await page.goto(`${project.path}/phases/02F`)
  await expect(box(page, "Failed tests")).toContainText(
    "Thesis-only pass possible from"
  )
  await expect(row(page, "Failed tests", "TST-01")).toContainText("Missing")
  await expect(button(page, ASK)).toBeDisabled()
  await expect(button(page, "Submit for review")).toBeDisabled()

  const why = dialog(page).getByLabel("Why did it fail, or why was it not run?")
  const next = dialog(page).getByLabel("What should be done next?")
  const save = dialog(page).getByRole("button", { name: "Save" })

  await button(page, "Explain TST-01").focus()
  await page.keyboard.press("Enter")
  await expect(
    dialog(page).getByRole("heading", {
      name: "TST-01 Peeling Efficiency (Fresh Tubers)",
    })
  ).toBeVisible()
  await save.press("Enter")
  await expect(dialog(page)).toContainText(
    "Say why it failed, or why it was not run."
  )
  await expect(dialog(page)).toContainText("Say what should be done next.")
  await expect(why).toHaveAttribute("aria-invalid", "true")
  await expect(next).toHaveAttribute("aria-invalid", "true")

  // Each message goes as soon as it is right.
  await why.fill("The blade is blunt.")
  await expect(dialog(page)).not.toContainText("Say why it failed")
  await next.fill("Sharpen it.")
  await expect(dialog(page)).not.toContainText("Say what should")
  await save.press("Enter")
  await expect(dialog(page)).toHaveCount(0)
  await expect(button(page, "Explain TST-01")).toBeFocused()
  await expect(row(page, "Failed tests", "TST-01")).toContainText("Sharpen it.")

  await button(page, "Explain TST-06").press("Enter")
  await why.fill(WHY)
  await next.fill(NEXT)
  await save.press("Enter")
  await expect(dialog(page)).toHaveCount(0)
  await expect(row(page, "Failed tests", "TST-06")).toContainText(NEXT)
  await expect(button(page, ASK)).toBeDisabled()

  for (let left = 3; left > 0; left -= 1) {
    const signs = box(page, "Sign-off").getByRole("button", { name: /^Sign/ })

    await expect(signs).toHaveCount(left)
    await signs.first().press("Enter")
    await dialog(page).getByRole("button", { name: "Sign" }).press("Enter")
    await expect(dialog(page)).toHaveCount(0)
  }

  await expect(button(page, ASK)).toBeEnabled()
  await button(page, ASK).press("Enter")
  await expect(dialog(page)).toContainText(
    "Submit P6 Prototype and tests for a thesis-only pass?"
  )
  await dialog(page).getByRole("button", { name: "Submit" }).press("Enter")
  await state(page, "In review")
  await expect(page.getByRole("main").locator("#phase-state")).toBeFocused()
  await expect(box(page, "Result")).toContainText("2 failed, 0 not run")
  await expect(button(page, ASK)).toHaveCount(0)
})

test("a safety test that fails must pass, and has no Explain", async ({
  page,
}) => {
  const { project, leader } = await makeFailedTest()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/02F-P6.3`)

  const tests = "Functional tests against the specification"

  // At most 3 s.
  await page
    .getByRole("table", { name: tests, exact: true })
    .getByLabel("Measured Result, row 4", { exact: true })
    .fill("3.4")
  await expect(row(page, tests, "TST-04")).toContainText("Fail")
  await expect(page.getByText("Saved")).toBeVisible()

  await page.goto(`${project.path}/phases/02F`)
  await expect(row(page, "Failed tests", "TST-04")).toContainText("Must pass")
  await expect(button(page, "Explain TST-04")).toHaveCount(0)
  await expect(button(page, "Explain TST-06")).toBeVisible()
  await expect(button(page, ASK)).toBeDisabled()
})

test("the supervisor opens only the thesis, whose page lists the test", async ({
  page,
}) => {
  test.slow()

  const { project, supervisor } = await makeFailedTest({ isSubmitted: true })
  const phase = `${project.path}/phases/02F`

  await signIn(page, supervisor.email)
  await page.goto("/reviews")
  await expect(row(page, "Phases", project.title)).toContainText(
    "For a thesis-only pass"
  )
  await page.goto(phase)
  await expect(box(page, "Result")).toContainText("Tests still fail")
  await expect(button(page, "Send back")).toBeVisible()
  await expect(button(page, "Approve")).toHaveCount(0)
  await expect(button(page, "Explain TST-06")).toHaveCount(0)

  await button(page, "Open thesis only").click()
  await dialog(page).getByLabel("Why, sent to the team").fill(REASON)
  await dialog(page).getByRole("button", { name: "Open thesis" }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })

  await page.goto(phase)
  await state(page, "Approved, thesis only")
  await expect(box(page, "Failed tests")).toContainText(WHY)
  await expect(
    box(page, "Result")
      .locator(".look-state")
      .filter({ hasText: "Blocked" })
      .locator(".look-ring")
  ).toHaveCount(1)

  await page.goto(`${project.path}/phases/02G`)
  await state(page, "Open")
  await expect(
    page.locator("section[aria-label]").first()
  ).toHaveAccessibleName("Limitations and future work")
  await expect(
    row(page, "Limitations and future work", "TST-06")
  ).toContainText(NEXT)

  // Why, a full sentence, has room for its words, and nothing has to be scrolled to.
  await page.setViewportSize({ width: 1280, height: 800 })

  const table = page.getByRole("table", { name: "Limitations and future work" })
  const why = table.getByRole("row").nth(1).getByRole("cell").nth(4)

  expect((await why.boundingBox())!.width).toBeGreaterThan(150)
  expect(
    await table.evaluate(
      ({ parentElement }) =>
        parentElement!.scrollWidth - parentElement!.clientWidth
    )
  ).toBe(0)
})

test("on a phone nothing scrolls sideways, in light and dark", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeFailedTest()

  await signIn(page, leader.email)

  const paths = ["phases/02F", "tools/02F-P6.3"]

  for (const viewport of [PHONE, { width: 768, height: 1024 }]) {
    await page.setViewportSize(viewport)

    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })

      for (const path of paths) {
        await page.goto(`${project.path}/${path}`)
        await expect(page.getByText("TST-06").first()).toBeVisible()
        expect(await sidewaysScroll(page)).toBe(0)
      }
    }
  }

  await page.setViewportSize(PHONE)
  await page.goto(`${project.path}/phases/02F`)
  await button(page, "Explain TST-06").click()
  await dialog(page)
    .getByLabel("What should be done next?")
    .fill("x".repeat(1000))
  await dialog(page).getByRole("button", { name: "Save" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(row(page, "Failed tests", "TST-06")).toContainText("xxxx")
  expect(await sidewaysScroll(page)).toBe(0)
})
