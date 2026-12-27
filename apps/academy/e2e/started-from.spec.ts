import {
  makeReadyProject,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { makeStartedProject, shortenPeeler } from "./support/linked"
import { expect, test, type Page } from "./support/test"

const BRIEF = "02A-P1.1"

const SYSTEM_REQS = "02A-P1.4"

const SPEC = "02A-P1.6"

const menu = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const fact = (page: Page, label: string) =>
  box(page, "What it brought")
    .getByRole("row")
    .filter({ has: page.getByText(label, { exact: true }) })

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

// Its label ends in the mark of a required cell.
const statement = (page: Page, row: number) =>
  page.getByLabel(new RegExp(`^Requirement Statement.*, row ${row}$`))

const rows = (page: Page, table: string) =>
  page.getByRole("table", { name: table }).getByRole("row")

for (const colorScheme of ["light", "dark"] as const) {
  test(`a linked project says what it came from and what changed since, in ${colorScheme}`, async ({
    page,
  }) => {
    test.setTimeout(120_000)

    const made = await makeStartedProject()
    const { linked, project, supervisor } = made

    await page.emulateMedia({ colorScheme })
    await signIn(page, supervisor.email)
    await page.goto(linked.path)
    await expect(page.getByText(/^Linked to IGA-/)).toBeVisible()

    // With the keyboard alone.
    await page
      .getByText(/^Linked to IGA-/)
      .getByRole("link")
      .focus()
    await page.keyboard.press("Enter")

    const from = box(page, "Started from")

    await expect(
      from.getByRole("link", { name: project.title })
    ).toHaveAttribute("href", project.path)
    await expect(from).toContainText("EQ-02 Abrasive Drum Peeler (Food-Grade)")
    await expect(from).toContainText("P4 Equipment and utilities, Version 1")
    await expect(from).toContainText("by Efua Ansah")
    await expect(fact(page, "Length")).toContainText("1800 mm")
    await expect(page.getByRole("columnheader", { name: "Now" })).toHaveCount(0)
    await expect(box(page, "Results")).toHaveCount(0)
    await expect(page.locator("main").getByRole("textbox")).toHaveCount(0)

    await shortenPeeler(made)
    await page.reload()
    await expect(
      page.getByText(
        "P4 changed after this project started. It is now version 2."
      )
    ).toBeVisible()
    await expect(fact(page, "Length")).toContainText("1600 mm")
    await expect(fact(page, "Width").getByRole("cell").last()).toHaveText(/-$/)

    await page.setViewportSize({ width: 375, height: 812 })
    await expect(page.getByRole("columnheader").first()).toBeHidden()
    expect(await sidewaysScroll(page)).toBe(0)
  })
}

test("an observer of only the linked project learns the source's title and ID, and no more", async ({
  page,
}) => {
  test.setTimeout(90_000)

  const { linked, project, observer } = await makeStartedProject()

  await signIn(page, observer.email)
  await page.goto(`${linked.path}/linked`)

  const from = box(page, "Started from")

  await expect(from).toContainText(project.title)
  await expect(from).toContainText(/IGA-/)
  await expect(from.getByRole("link")).toHaveCount(0)
  expect(await page.content()).not.toContain(project.id)

  // Nobody saved it, so there is nothing to read yet.
  await page.goto(`${linked.path}/tools/${SYSTEM_REQS}`)
  await expect(page.getByText("Not started yet")).toBeVisible()

  await page.goto(project.path)
  await expect(page.getByText("Page not found")).toBeVisible()
})

test("the first phase starts with what was carried, and keeps it from the first save", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { linked, leader } = await makeStartedProject()

  const open = (toolId: string) => page.goto(`${linked.path}/tools/${toolId}`)

  await signIn(page, leader.email)
  await open(BRIEF)
  await expect(
    page.getByLabel("Background Context *", { exact: true })
  ).toHaveValue(/^Custom machine EQ-02/)
  await expect(
    page.getByLabel("Problem Statement *", { exact: true })
  ).toHaveValue(/needs a custom machine/)

  await open(SPEC)
  await expect(cell(page, "Specification Parameter", 1)).toHaveValue(
    "Maximum machine length"
  )
  await expect(cell(page, "Specification Parameter", 6)).toHaveValue("Material")
  await expect(cell(page, "Specification Parameter", 7)).toHaveValue("")
  await expect(cell(page, "Specification Parameter", 18)).toHaveValue("")
  await expect(cell(page, "Specification Parameter", 19)).toHaveCount(0)
  await expect(cell(page, "Complete?", 1)).toHaveValue("TBD or gap")

  await open(SYSTEM_REQS)
  await expect(statement(page, 1)).toHaveValue(
    "Meet the design duty: 1,150 kg/hr; <2% peel residue."
  )
  await expect(statement(page, 7)).toHaveValue("")
  await expect(statement(page, 13)).toHaveCount(0)

  // Opening them wrote nothing.
  for (const toolId of [BRIEF, SPEC, SYSTEM_REQS]) {
    expect(await recordOf(linked.id, toolId)).toBeUndefined()
  }

  await cell(page, "System Element", 1).click()
  await page.getByRole("option").first().click()
  await expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(linked.id, SYSTEM_REQS))?.payload),
      { timeout: 15_000 }
    )
    .toContain("SR-006")

  // They can be picked now.
  await open(SPEC)
  await cell(page, "Source Req", 1).click()
  await expect(page.getByRole("checkbox", { name: /^SR-00/ })).toHaveCount(6)
  await page.keyboard.press("Escape")

  await open(SYSTEM_REQS)
  await page.getByRole("button", { name: /^Remove.*SR-002/ }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /^Remove/ })
    .click()
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(linked.id, SYSTEM_REQS))?.payload)
    )
    .not.toContain("SR-002")
  await page.reload()
  await expect(statement(page, 11)).toBeVisible()
  await expect(statement(page, 12)).toHaveCount(0)
  await expect(
    rows(page, "System requirements").getByText("SR-002")
  ).toHaveCount(0)

  await page.goto(`${linked.path}/phases/02A`)
  await expect(rows(page, "Checks").filter({ hasText: "G-1.3" })).toContainText(
    "Failed"
  )
})

test("a project with no link has none of it", async ({ page }) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await expect(menu(page).getByRole("link", { name: "Overview" })).toBeVisible()
  await expect(
    menu(page).getByRole("link", { name: "Linked projects" })
  ).toHaveCount(0)
  await expect(page.getByText(/^Linked to/)).toHaveCount(0)
  await page.goto(`${project.path}/tools/${SYSTEM_REQS}`)
  await expect(statement(page, 12)).toHaveValue("")
  await expect(statement(page, 13)).toHaveCount(0)
})
