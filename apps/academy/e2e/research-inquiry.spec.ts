import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import { sampleClarifications, sampleInquiry } from "@/scripts/db/seed-inquiry"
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
  const made = await makeReadyProject({ output: "research", researchFirst: "" })

  for (const [toolId, values] of [
    [PROBLEM_FILTER, sampleProblems],
    [STAKEHOLDER_CONTEXT, sampleContext],
    [RESEARCH_AIMS, sampleInquiry],
    [RESEARCH_BRIEF, sampleClarifications],
  ] as const) {
    await saveAs(made.leader, made.project.id, toolId, values)
  }

  return made
}

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const rowOf = (page: Page, table: string, text: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ hasText: text })

const BRIEF = "Research problem definition brief"

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

test("a new project's two screens start empty, on their least number of rows", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject({
    output: "research",
    researchFirst: "",
  })

  await signIn(page, leader.email)
  await page.goto(toolOf(project, RESEARCH_AIMS))
  await expect(
    page.getByRole("textbox", { name: /^Research aim/ })
  ).toHaveValue("")
  await expect(total(page, "Objectives traced")).toHaveText("0 of 3")
  await expect(total(page, "Questions verified")).toHaveText("0 of 4")
  await expect(page.getByText("is not one of the options")).toHaveCount(0)

  await page.goto(toolOf(project, RESEARCH_BRIEF))
  await expect(total(page, "Clarifications closed")).toHaveText("0 of 1")
  await expect(rowOf(page, BRIEF, "Failed")).toHaveCount(4)
})

test("emptying a linked problem breaks the trace at once, with the keyboard alone, and stays after a reload", async ({
  page,
}) => {
  const { project, leader } = await makeResearch()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, RESEARCH_AIMS))
  await expect(total(page, "Objectives traced")).toHaveText("4 of 4")
  await expect(total(page, "Questions verified")).toHaveText("5 of 5")
  await expect(cell(page, "Traces to", 5)).toHaveText("PRB-02")
  await expect(page.getByText("Problems with no objective")).toBeVisible()
  await expect(page.getByText("Objectives with no question")).toBeVisible()

  await cell(page, "Linked Problem", 4).press("Enter")
  await page.getByRole("checkbox", { name: /^PRB-04:/ }).press("Space")
  await page.keyboard.press("Escape")
  await expect(cell(page, "Linked Problem", 4)).toBeFocused()

  const broken = async () => {
    await expect(cell(page, "Traceable?", 4)).toHaveText("No")
    await expect(cell(page, "Traces to", 4)).toHaveText("-")
    await expect(total(page, "Objectives traced")).toHaveText("3 of 4")
    await expect(total(page, "Questions verified")).toHaveText("4 of 5")
    await expect(
      page.getByText("PRB-04: Low-cost, rapid exit-moisture proxy")
    ).toBeVisible()
  }

  await broken()
  await keeps(project.id, RESEARCH_AIMS, /^(?!.*"problems":"PRB-04")/)
  await page.reload()
  await broken()

  await page.goto(`${project.path}/phases/04A`)
  await expect(rowOf(page, "Checks", "CHK-03")).toContainText(
    "Not settled yet: OBJ-04, RQ-04."
  )
})

test("a problem added on P1.1 can be picked on P1.3, and a removed one is a wrong answer", async ({
  page,
}) => {
  const { project, leader } = await makeResearch()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROBLEM_FILTER))
  await page.getByRole("button", { name: "Add row" }).first().click()
  await cell(page, "Underlying Need / Root Problem", 5).click()

  const dialog = page.getByRole("dialog")

  await dialog.getByRole("textbox").fill("Even heat across the duct.")
  await dialog.getByRole("button", { name: "Done" }).click()
  await page.getByRole("button", { name: "Remove PRB-03" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click()
  await keeps(project.id, PROBLEM_FILTER, /^(?!.*"id":"PRB-03").*Even heat/)

  await page.goto(toolOf(project, RESEARCH_AIMS))

  const wrong = page.getByText("PRB-03 is not one of the options")

  await expect(wrong).toBeVisible()
  await expect(cell(page, "Traceable?", 3)).toHaveText("No")

  await cell(page, "Linked Problem", 3).click()
  await page
    .getByRole("checkbox", { name: "PRB-05: Even heat across the duct." })
    .click()
  await page.keyboard.press("Escape")
  await expect(wrong).toHaveCount(0)
  await expect(cell(page, "Traceable?", 3)).toHaveText("Yes")
  await expect(cell(page, "Traces to", 3)).toHaveText("PRB-05")
})

test("an open clarification fails the last row of the brief, which is whole on a laptop", async ({
  page,
}) => {
  const { project, leader } = await makeResearch()

  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, leader.email)
  await page.goto(toolOf(project, RESEARCH_BRIEF))

  const brief = page.getByRole("table", { name: BRIEF })
  const last = rowOf(page, BRIEF, "Stakeholder Walkthrough")

  await expect(last).toContainText("Clarifications: 3 of 3 closed")
  await expect(rowOf(page, BRIEF, "Failed")).toHaveCount(0)
  expect(
    await brief.evaluate(
      ({ parentElement: box }) => box!.scrollWidth - box!.clientWidth
    )
  ).toBe(0)

  await cell(page, "Status", 2).first().click()
  await page.getByRole("option", { name: "Open", exact: true }).click()
  await expect(total(page, "Clarifications closed")).toHaveText("2 of 3")
  await expect(last).toHaveAttribute("data-warns", "true")
  await keeps(project.id, RESEARCH_BRIEF, /"status":"Open"/)

  await page.goto(`${project.path}/phases/04A`)
  await expect(rowOf(page, "Checks", "CHK-04")).toContainText(
    "Not settled yet: CLR-02."
  )
})

test("No change needed goes with no place, and the message leaves with the mistake", async ({
  page,
}) => {
  const { project, leader } = await makeResearch()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, RESEARCH_BRIEF))

  const wrong = page.getByText("Pick either the places or No change needed.")
  const none = page.getByRole("checkbox", { name: "No change needed" })

  await cell(page, "Updated In", 2).click()
  await none.click()
  await page.keyboard.press("Escape")
  await expect(wrong).toBeVisible()
  await expect(total(page, "Clarifications closed")).toHaveText("2 of 3")

  await cell(page, "Updated In", 2).click()
  await none.click()
  await page.keyboard.press("Escape")
  await expect(wrong).toHaveCount(0)
  await expect(total(page, "Clarifications closed")).toHaveText("3 of 3")
})

test("the supervisor reads both screens and can comment, with nothing to type in", async ({
  page,
}) => {
  const { project, supervisor } = await makeResearch()

  await signIn(page, supervisor.email)

  for (const [toolId, name, row] of [
    [RESEARCH_AIMS, "Target Metric", "RQ-01"],
    [RESEARCH_BRIEF, "Resolution / Action Taken", "CLR-01"],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(cell(page, name, 1)).not.toBeEditable()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(
      page.getByRole("button", { name: `Comments on ${row}` })
    ).toBeVisible()
  }
})

test("on a phone each row is a card, and nothing scrolls sideways", async ({
  page,
}) => {
  const { project, leader } = await makeResearch()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of [RESEARCH_AIMS, RESEARCH_BRIEF]) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByRole("table").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
