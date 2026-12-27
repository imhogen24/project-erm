import { PROBLEM_FILTER, STAKEHOLDER_CONTEXT } from "@/lib/tool-id"
import { sampleContext, sampleProblems } from "@/scripts/db/seed-problem"

import {
  makeReadyProject,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

async function makeResearch() {
  const made = await makeReadyProject(
    { output: "research", researchFirst: "" },
    "AC-RD"
  )

  const { project, leader } = made

  await saveAs(leader, project.id, PROBLEM_FILTER, sampleProblems)
  await saveAs(leader, project.id, STAKEHOLDER_CONTEXT, sampleContext)

  return made
}

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Checks" })
    .getByRole("row")
    .filter({ hasText: id })

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

async function pick(page: Page, name: string, row: number, option: string) {
  await cell(page, name, row).click()
  await page.getByRole("option", { name: option, exact: true }).click()
  await expect(cell(page, name, row)).toBeFocused()
}

test("a new project's screens start empty, on their least number of rows", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject(
    { output: "research", researchFirst: "" },
    "AC-RD"
  )

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROBLEM_FILTER))
  await expect(total(page, "Problems free of bias")).toHaveText("0 of 3")
  await expect(total(page, "Gaps mapped")).toHaveText("0 of 3")
  await expect(page.getByPlaceholder("A solution, or None")).toHaveCount(3)
  await expect(cell(page, "Bias Removed?", 1)).toHaveText("No")
  await expect(cell(page, "Underlying Need / Root Problem", 1)).toHaveValue("")

  await page.goto(toolOf(project, STAKEHOLDER_CONTEXT))
  await expect(total(page, "Stakeholders aligned")).toHaveText("0 of 4")
  await expect(total(page, "Boundaries locked")).toHaveText("0 of 4")
  await expect(page.getByText("Nothing drawn yet")).toBeVisible()
  await expect(cell(page, "Sign-Off Req?", 1)).not.toHaveText("No")
})

test("the counts follow the typing, and a check names what is not settled", async ({
  page,
}) => {
  const { project, leader } = await makeResearch()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROBLEM_FILTER))
  await expect(total(page, "Problems free of bias")).toHaveText("4 of 4")
  await expect(total(page, "Gaps mapped")).toHaveText("4 of 4")

  await pick(page, "Bias Removed?", 3, "No")
  await expect(total(page, "Problems free of bias")).toHaveText("3 of 4")
  await keeps(project.id, PROBLEM_FILTER, /"biasRemoved":"No"/)
  await page.reload()
  await expect(total(page, "Problems free of bias")).toHaveText("3 of 4")

  await page.goto(`${project.path}/phases/04A`)
  await expect(check(page, "CHK-01")).toContainText("Not settled yet: PRB-03.")
  await expect(check(page, "CHK-02")).toContainText("Passed")
  // The canvas is still empty.
  await expect(
    page
      .getByRole("table", { name: "Screens" })
      .getByRole("row")
      .filter({ hasText: "Stakeholder & Context" })
  ).toContainText("1 answer")
})

test("a removed problem leaves the other IDs and shows where it was picked, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makeResearch()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROBLEM_FILTER))
  await page.getByRole("button", { name: "Remove PRB-03" }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .press("Enter")
  await expect(
    page.getByRole("button", { name: "Remove PRB-04" })
  ).toBeFocused()

  const wrong = page.getByText("PRB-03 is not one of the options")

  await expect(wrong).toBeVisible()
  await expect(total(page, "Problems free of bias")).toHaveText("3 of 3")
  await expect(total(page, "Gaps mapped")).toHaveText("3 of 4")

  await page.getByRole("button", { name: "Add row" }).first().press("Enter")
  await expect(page.getByText("PRB-05", { exact: true })).toBeVisible()
  await expect(total(page, "Problems free of bias")).toHaveText("3 of 4")

  // Another pick takes the message away, and the phases are listed by name.
  await cell(page, "Linked Problem", 3).press("Enter")
  await page.getByRole("checkbox", { name: /^PRB-01:/ }).press("Space")
  await page.keyboard.press("Escape")
  await expect(wrong).toHaveCount(0)
  await expect(cell(page, "Linked Problem", 3)).toBeFocused()
  await cell(page, "Target Phase", 3).press("Enter")

  for (const name of [
    "P2 Field investigation",
    "P3 Literature and earlier inventions",
    "P4 Compare technologies",
    "P5 Feasibility",
    "P6 Experiments",
    "P7 Proof of concept",
  ]) {
    await expect(page.getByRole("checkbox", { name })).toBeVisible()
  }

  await expect(page.getByRole("checkbox")).toHaveCount(6)
})

test("the supervisor reads the screens, and a changed limit is followed at once", async ({
  page,
}) => {
  const { project, supervisor } = await makeResearch()

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/limits`)
  await page
    .getByRole("button", { name: "Change minimum stakeholders" })
    .click()

  const dialog = page.getByRole("dialog")
  const wrong = dialog.getByText("Enter a whole number from 1 to 50.")

  await dialog.getByLabel("Why").fill("Ask two more mills.")

  for (const value of ["0", "4.5"]) {
    await dialog.getByLabel("Value").fill(value)
    await dialog.getByRole("button", { name: "Save" }).click()
    await expect(wrong).toBeVisible()
  }

  await dialog.getByLabel("Value").fill("6")
  await expect(wrong).toHaveCount(0)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)

  await page.goto(`${project.path}/phases/04A`)
  await expect(check(page, "CHK-02")).toContainText(
    "Only 5 of 6 stakeholders are complete."
  )

  await page.goto(toolOf(project, STAKEHOLDER_CONTEXT))
  await expect(page.getByText("Add at least 6 rows.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  await expect(cell(page, "Engagement", 1)).not.toBeEditable()
  await expect(
    page.getByRole("button", { name: "Comments on STK-01" })
  ).toBeVisible()
})

test("on a phone each row is a card, and nothing scrolls sideways", async ({
  page,
}) => {
  const { project, leader } = await makeResearch()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const address of [
      toolOf(project, PROBLEM_FILTER),
      toolOf(project, STAKEHOLDER_CONTEXT),
      `${project.path}/phases/04A`,
    ]) {
      await page.goto(address)
      await expect(page.getByRole("table").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
