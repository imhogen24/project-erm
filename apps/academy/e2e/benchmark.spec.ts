import { personProjectRoles } from "@/db/schema"
import { CRITERIA_AND_WEIGHTS, TECH_REGISTRY } from "@/lib/tool-id"
import { sampleCriteria, sampleRegistry } from "@/scripts/db/seed-benchmark"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { lockProject } from "@/server/projects/with-project"

import {
  makeReadyProject,
  openFieldInvestigation,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Locator, type Page } from "./support/test"

// A research project in its fourth phase, with the sheet's sample on both screens.
async function makeComparison() {
  const made = await makeReadyProject({ output: "research", researchFirst: "" })
  const { project, leader, supervisor } = made

  await openFieldInvestigation(made)
  await withDatabase((database) =>
    database.transaction(async (transaction) => {
      await lockProject(transaction, project.id)

      const by = { transaction, actor: supervisor.id, projectId: project.id }
      const now = new Date()

      for (const [workbook, next] of [
        ["04B", "04C"],
        ["04C", "04D"],
      ] as const) {
        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, { workbook: next, now })
      }

      await transaction
        .insert(personProjectRoles)
        .values([
          { projectId: project.id, personId: leader.id, role: "DE" },
          { projectId: project.id, personId: leader.id, role: "AN" },
        ])
        .onConflictDoNothing()
    })
  )
  await saveAs(leader, project.id, CRITERIA_AND_WEIGHTS, sampleCriteria)
  await saveAs(leader, project.id, TECH_REGISTRY, sampleRegistry)

  return made
}

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

// The box of the grid that is on the screen: there is a copy for a phone.
const valueOf = (page: Page, option: string, criterion: string) =>
  page.getByRole("textbox", {
    name: `${option} Value, ${criterion}`,
    exact: true,
  })

// How much of what is typed in a box is out of its sight.
const cutOff = (box: Locator) =>
  box.evaluate((input) => input.scrollWidth - input.clientWidth)

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const checkRow = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Checks" })
    .getByRole("row")
    .filter({ hasText: id })

const keeps = (projectId: string, toolId: string, text: string) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toContain(text)

test("weighs the criteria, and stops a total that is not 100%", async ({
  page,
}) => {
  const { project, leader } = await makeComparison()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, CRITERIA_AND_WEIGHTS))

  const names = page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("link", { name: /Criteria & Weights|Tech & Market Registry/ })

  await expect(names).toHaveText([
    /Criteria & Weights/,
    /Tech & Market Registry/,
  ])
  await expect(total(page, "Boundaries locked")).toHaveText("4 of 4")
  await expect(total(page, "Criteria approved")).toHaveText("6 of 6")
  await expect(total(page, "Total weight")).toHaveText("100.0%")

  const weight = cell(page, "MCDA Weight", 6)
  const notFull = page.getByText("They must total 100%.")

  await weight.fill("0")
  await expect(page.getByText("The weight must be more than 0.")).toBeVisible()
  await weight.fill("8")
  await expect(page.getByText("The weight must be more than 0.")).toHaveCount(0)
  await expect(total(page, "Total weight")).toHaveText("98.0%")
  await expect(notFull).toHaveText(
    "The weights total 98.0%. They must total 100%."
  )
  await keeps(project.id, CRITERIA_AND_WEIGHTS, '"weight":8')

  await page.goto(`${project.path}/phases/04D`)
  await expect(checkRow(page, "CHK-01")).toContainText("Failed")
  await expect(checkRow(page, "CHK-01")).toContainText(
    "The weights total 98.0%"
  )
  await expect(checkRow(page, "CHK-02")).toContainText("Passed")
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  await page.goto(toolOf(project, CRITERIA_AND_WEIGHTS))
  await expect(weight).toHaveValue("8")
  await weight.fill("10")
  await expect(notFull).toHaveCount(0)

  // The same name twice, then another that the grid of P4.2 follows.
  const name = cell(page, "Criterion Name", 1)

  await name.fill("Solar / Renewable Thermal Fraction")
  await expect(page.getByText(/the same Criterion Name as/)).toHaveCount(2)
  await name.fill("Heat per kilogram of water")
  await expect(page.getByText(/the same Criterion Name as/)).toHaveCount(0)
  await keeps(project.id, CRITERIA_AND_WEIGHTS, "Heat per kilogram of water")

  await page.goto(toolOf(project, TECH_REGISTRY))
  await expect(
    page
      .getByRole("table", { name: "Normalized raw performance data" })
      .getByRole("cell", { name: "Heat per kilogram of water" })
  ).toBeVisible()
  await expect(valueOf(page, "ALT-01", "CRT-01")).toHaveValue("4.8")
})

test("registers the options, and keeps each value with its own", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeComparison()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, TECH_REGISTRY))

  for (const [name, text] of [
    ["Options included", "5 of 5"],
    ["Measured or from literature", "4 of 5"],
    ["High credibility", "3 of 5"],
    ["Average TRL", "8.0"],
    ["Values filled in", "30 of 30"],
  ] as const) {
    await expect(total(page, name)).toHaveText(text)
  }

  const wrongTrl = page.getByText("Enter a whole number from 1 to 9.")

  for (const trl of ["10", "6.5"]) {
    await cell(page, "TRL", 1).fill(trl)
    await expect(wrongTrl).toBeVisible()
  }

  await cell(page, "TRL", 1).fill("9")
  await expect(wrongTrl).toHaveCount(0)
  await cell(page, "Data Year", 1).fill("25")
  await expect(page.getByText("Enter a year, such as 2025.")).toBeVisible()
  await cell(page, "Data Year", 1).fill("2025")

  const missing = valueOf(page, "ALT-02", "CRT-03")

  await missing.fill("")
  await expect(total(page, "Values filled in")).toHaveText("29 of 30")
  await expect(page.getByText("ALT-02: score criterion 3.")).toBeVisible()
  await keeps(project.id, TECH_REGISTRY, '"CRT-02":{"value":65},"CRT-04"')

  await page.goto(`${project.path}/phases/04D`)
  await expect(checkRow(page, "CHK-02")).toContainText(
    "Values missing: ALT-02."
  )

  await page.goto(toolOf(project, TECH_REGISTRY))
  await missing.fill("4")

  // A sixth option is in the grid before it is saved.
  await page.getByRole("button", { name: "Add row" }).click()
  await cell(page, "Short Name", 6).fill("Heat pump")
  await expect(
    page.getByRole("columnheader", { name: "ALT-06 Heat pump" })
  ).toBeVisible()
  await valueOf(page, "ALT-06", "CRT-04").fill("1234567.8901")
  await expect(total(page, "Values filled in")).toHaveText("31 of 36")
  await keeps(project.id, TECH_REGISTRY, "1234567.8901")

  await page.reload()
  await expect(valueOf(page, "ALT-06", "CRT-04")).toHaveValue("1234567.8901")

  // The longest number the box takes is read in full.
  const longest = valueOf(page, "ALT-01", "CRT-01")

  await page.setViewportSize({ width: 1440, height: 900 })
  await longest.fill("999999999.1234")
  await longest.blur()
  await expect(longest).toHaveValue("999999999.1234")
  expect(await cutOff(longest)).toBe(0)

  await page.getByRole("button", { name: /^Remove .*ALT-02/ }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(total(page, "Values filled in")).toHaveText("25 of 30")
  await expect(valueOf(page, "ALT-03", "CRT-01")).toHaveValue("3.6")
  await expect(valueOf(page, "ALT-06", "CRT-04")).toHaveValue("1234567.8901")
})

test("the supervisor types nothing here, and sets the least number of options", async ({
  page,
}) => {
  const { project, supervisor } = await makeComparison()

  await signIn(page, supervisor.email)

  for (const [toolId, name] of [
    [CRITERIA_AND_WEIGHTS, "Criterion Name"],
    [TECH_REGISTRY, "Short Name"],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(cell(page, name, 1)).toBeDisabled()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  }

  await expect(valueOf(page, "ALT-01", "CRT-01")).toHaveCount(0)
  await page.goto(`${project.path}/limits`)

  const limit = page.getByRole("row").filter({ hasText: "Minimum options" })

  await expect(limit).toContainText("P4 Compare technologies")
  await expect(
    page.getByRole("row").filter({ hasText: "Minimum criteria" })
  ).toContainText("P4 Compare technologies")
  await limit.getByRole("button", { name: "Change" }).click()

  const dialog = page.getByRole("dialog")

  await dialog.getByLabel("Value").fill("6")
  await dialog.getByLabel("Why").fill("The class compares six.")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)

  await page.goto(toolOf(project, TECH_REGISTRY))
  await expect(page.getByText("Add at least 6 rows.")).toBeVisible()
  await page.goto(`${project.path}/phases/04D`)
  await expect(checkRow(page, "CHK-02")).toContainText(
    "Only 5 of 6 options are included."
  )
})

test("on a phone the grid shows one option at a time, by keyboard too", async ({
  page,
}) => {
  const { project, leader } = await makeComparison()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of [CRITERIA_AND_WEIGHTS, TECH_REGISTRY]) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByRole("table").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }

  await expect(valueOf(page, "ALT-01", "CRT-01")).toHaveValue("4.8")
  await expect(valueOf(page, "ALT-03", "CRT-01")).toHaveCount(0)

  const third = page.getByRole("button", { name: "ALT-03", exact: true })

  await third.focus()
  await page.keyboard.press("Enter")
  await expect(valueOf(page, "ALT-03", "CRT-01")).toHaveValue("3.6")
  await expect(valueOf(page, "ALT-01", "CRT-01")).toHaveCount(0)
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(page.locator(":focus")).toBeVisible()
})
