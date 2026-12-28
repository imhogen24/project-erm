import { BUILD_SAFETY, TEST_VS_SPEC } from "@/lib/tool-id"

import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeFailedTest } from "./support/failed-tests"
import { makePrototype } from "./support/prototype"
import { expect, test, type Locator, type Page } from "./support/test"

test.describe.configure({ timeout: 120_000 })

const TESTS = "Functional tests against the specification"

const ORDERS = "Change orders and re-tests"

const CAD_FIRST = "The CAD must show this change before it is closed."

const RETEST_FIRST = "Test again, and pass, before this is closed."

const AGAIN = "Tested Again After the Change?"

type Made = { project: { id: string; path: string } }

const toolOf = ({ project }: Made, toolId: string = TEST_VS_SPEC) =>
  `${project.path}/tools/${toolId}`

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const order = (page: Page, id: string) =>
  table(page, ORDERS).getByRole("row").filter({ hasText: id })

const cell = (page: Page, name: string, at: number, tableName = ORDERS) =>
  table(page, tableName).getByLabel(`${name}, row ${at}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  table(page, "Checks")
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const keeps = (
  { project }: Made,
  text: RegExp,
  toolId: string = TEST_VS_SPEC
) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(project.id, toolId))?.payload),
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

// Ticks one of several picks, with the keyboard alone.
async function tick(page: Page, at: Locator, column: string, option: RegExp) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page
    .getByRole("group", { name: column, exact: true })
    .getByRole("checkbox", { name: option })

  await listed.focus()
  await page.keyboard.press("Space")
  await expect(listed).toBeChecked()
  await page.keyboard.press("Escape")
  await expect(at).toBeFocused()
}

async function remove(page: Page, id: string) {
  await button(page, `Remove ${id}`).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
}

test("a change order follows its test, and is closed once the test passes again", async ({
  page,
}) => {
  const made = await makeFailedTest()
  const phase = `${made.project.path}/phases/02F`

  await signIn(page, made.leader.email)
  await page.goto(toolOf(made))
  await expect(order(page, "ECO-P6-01")).toContainText("Pending re-test")
  await expect(order(page, "ECO-P6-02")).toContainText("Passed (FIT-01)")
  await expect(order(page, "ECO-P6-03")).toContainText("Passed (FIT-04)")
  await expect(total(page, "Closed change orders")).toHaveText("2 of 3")
  await expect(total(page, "Open change orders")).toHaveText("1")

  const status = cell(page, "ECO Status", 1)

  await pick(page, status, "Closed")
  await expect(page.getByText(RETEST_FIRST)).toBeVisible()
  await expect(status).toHaveAttribute("aria-invalid", "true")
  await pick(page, cell(page, "CAD Rev B?", 1), "Pending")
  await expect(page.getByText(CAD_FIRST)).toBeVisible()
  await expect(page.getByText(RETEST_FIRST)).toHaveCount(0)
  await pick(page, cell(page, "CAD Rev B?", 1), "Yes")
  await expect(page.getByText(CAD_FIRST)).toHaveCount(0)
  await pick(page, cell(page, AGAIN, 1), "Yes")
  await expect(order(page, "ECO-P6-01")).toContainText("Failed (TST-06)")
  await expect(page.getByText(RETEST_FIRST)).toBeVisible()

  // Repaired, run and typed again under the same ID.
  await cell(page, "Measured Result", 6, TESTS).fill("0")
  await expect(order(page, "ECO-P6-01")).toContainText("Passed (TST-06)")
  await expect(page.getByText(RETEST_FIRST)).toHaveCount(0)
  await expect(status).not.toHaveAttribute("aria-invalid", "true")
  await expect(total(page, "Closed change orders")).toHaveText("3 of 3")
  await expect(total(page, "Open change orders")).toHaveText("0")
  await keeps(made, /"measured":0,.*"testedAgain":"Yes"/)

  await page.goto(phase)

  for (let number = 1; number <= 10; number += 1) {
    await expect(check(page, `G-6.${number}`)).toContainText("Passed")
  }
})

test("a removed change order leaves its failed test without one, and one about a deviation stops the pass", async ({
  page,
}) => {
  const made = await makeFailedTest()
  const phase = `${made.project.path}/phases/02F`

  await signIn(page, made.leader.email)
  await page.goto(phase)
  await expect(check(page, "G-6.8")).toContainText("Not passed: TST-06.")
  await expect(check(page, "G-6.9")).toContainText("1 open")
  await expect(check(page, "G-6.9")).toContainText("Not closed: ECO-P6-01.")
  await expect(check(page, "G-6.10")).toContainText("2 of 2")
  await expect(
    table(page, "Release list").getByRole("row").filter({ hasText: "REL-05" })
  ).toContainText("Prototype Evaluation Report (D187)")
  await expect(table(page, "Sign-off")).toContainText(
    "Tests against the specification, and trials"
  )

  await page.goto(toolOf(made))
  await pick(page, cell(page, "ECO Status", 2), "Open")
  await remove(page, "ECO-P6-01")
  await expect(button(page, "Remove ECO-P6-02")).toBeFocused()
  await keeps(made, /^(?!.*"id":"ECO-P6-01").*"id":"ECO-P6-02"/)

  await page.goto(phase)
  await expect(check(page, "G-6.9")).toContainText(
    "No change order for: TST-06."
  )
  await expect(check(page, "G-6.10")).toContainText("Not closed: ECO-P6-02.")
  await expect(button(page, "Submit for a thesis-only pass")).toBeDisabled()
})

test("a new change order is written with the keyboard, keeps its picks when a test is renamed, and marks one that is gone", async ({
  page,
}) => {
  const made = await makePrototype()

  await signIn(page, made.leader.email)
  await page.goto(toolOf(made))
  await remove(page, "ECO-P6-01")
  await remove(page, "ECO-P6-02")
  await expect(total(page, "Closed change orders")).toHaveText("0 of 0")

  // The one under this table, after the one of the tests.
  await button(page, "Add row").nth(1).press("Enter")
  await expect(button(page, "Remove ECO-P6-03")).toBeVisible()
  await expect(cell(page, "CAD Rev B?", 1)).toHaveText("Pending")
  await expect(cell(page, AGAIN, 1)).toHaveText("No")
  await expect(cell(page, "ECO Status", 1)).toHaveText("Open")

  await tick(
    page,
    cell(page, "Linked Test/Dev", 1),
    "Linked Test/Dev",
    /^DEV-02/
  )
  await tick(
    page,
    cell(page, "Linked Test/Dev", 1),
    "Linked Test/Dev",
    /^TST-06/
  )
  await tick(
    page,
    cell(page, "Regression Test", 1),
    "Regression Test",
    /^FIT-01/
  )
  await pick(page, cell(page, AGAIN, 1), "Yes")
  await expect(order(page, "ECO-P6-03")).toContainText(
    "Passed (FIT-01, TST-06)"
  )

  await cell(page, "Test / Performance Metric", 6, TESTS).fill("Overnight wash")
  await expect(
    order(page, "ECO-P6-03").getByTitle("TST-06: Overnight wash")
  ).toBeVisible()
  await keeps(made, /"metric":"Overnight wash"/)
  await keeps(made, /"links":"[^"]*TST-06/)

  await page.goto(toolOf(made, BUILD_SAFETY))
  await remove(page, "DEV-02")
  await keeps(made, /^(?!.*"id":"DEV-02")/, BUILD_SAFETY)

  const GONE = "DEV-02 is not one of the options"

  await page.goto(toolOf(made))
  await expect(page.getByText(GONE)).toBeVisible()

  const links = cell(page, "Linked Test/Dev", 1)

  await links.focus()
  await page.keyboard.press("Enter")
  await page.getByRole("checkbox", { name: "DEV-02" }).press("Space")
  await page.keyboard.press("Escape")
  await expect(page.getByText(GONE)).toHaveCount(0)
})

test("the supervisor only reads and comments on a change order, and nothing scrolls sideways on a phone", async ({
  page,
}) => {
  const made = await makeFailedTest()

  await signIn(page, made.supervisor.email)
  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(toolOf(made))
    await expect(order(page, "ECO-P6-03")).toContainText("Passed (FIT-04)")
    await expect(
      page.locator("form input:enabled:not([readonly])")
    ).toHaveCount(0)
    await expect(button(page, "Add row")).toHaveCount(0)
    await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0)
    expect(await sidewaysScroll(page)).toBe(0)
  }

  await button(page, "Comments on ECO-P6-01").click()

  const panel = page.getByRole("dialog")

  await panel.getByRole("textbox").fill("Which gasket?")
  await panel.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(panel.getByText("Which gasket?")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(panel).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: /^Comments on ECO-P6-01/ })
  ).toBeFocused()
})
