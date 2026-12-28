import { RESEARCH_AIMS, SEARCH_STRATEGY, SOURCE_SCREENING } from "@/lib/tool-id"
import { sampleInquiry } from "@/scripts/db/seed-inquiry"
import { sampleScreening, sampleSearch } from "@/scripts/db/seed-literature"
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
import { expect, test, type Page } from "./support/test"

// A research project in its literature review, with the sheet's rows. The first phase
// holds the questions and objectives they pick.
async function makeReview() {
  const made = await makeReadyProject({ output: "research", researchFirst: "" })
  const { project, leader, supervisor } = made

  await saveAs(leader, project.id, RESEARCH_AIMS, sampleInquiry)
  await openFieldInvestigation(made)
  await withDatabase((database) =>
    database.transaction(async (transaction) => {
      await lockProject(transaction, project.id)

      const by = { transaction, actor: supervisor.id, projectId: project.id }
      const now = new Date()

      await movePhase(by, {
        workbook: "04B",
        from: "open",
        to: "approved",
        now,
      })
      await openPhase(by, { workbook: "04C", now })
    })
  )
  await saveAs(leader, project.id, SEARCH_STRATEGY, sampleSearch)
  await saveAs(leader, project.id, SOURCE_SCREENING, sampleScreening)

  return made
}

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const dropped = (page: Page) =>
  page.getByLabel(/^Dropped by title or abstract, not listed above/)

const FUNNEL = "PRISMA 2020 screening funnel & eligibility gate"

const stage = (page: Page, name: string) =>
  page
    .getByRole("table", { name: FUNNEL })
    .getByRole("row")
    .filter({ hasText: name })

const checkRow = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Checks" })
    .getByRole("row")
    .filter({ hasText: id })

async function choose(page: Page, name: string, row: number, option: string) {
  await cell(page, name, row).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

test("the searches add up as they are typed, and a wrong number says so until it is right", async ({
  page,
}) => {
  const { project, leader } = await makeReview()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SEARCH_STRATEGY))
  await expect(
    page.getByText("This is a technical review only.", { exact: false })
  ).toBeVisible()
  await expect(total(page, "Review limits locked")).toHaveText("4 of 4")
  await expect(total(page, "Searches executed")).toHaveText("5 of 5")
  await expect(total(page, "Total records")).toHaveText("134")
  await expect(total(page, "Duplicates")).toHaveText("25")
  await expect(total(page, "Unique records")).toHaveText("109")
  await expect(cell(page, "Net Unique", 1)).toHaveText("42")

  const duplicates = cell(page, "Duplicates", 1)
  const tooMany = page.getByText("This is more than the records found.")

  await duplicates.fill("50")
  await expect(tooMany).toBeVisible()
  await expect(duplicates).toHaveAttribute("aria-invalid", "true")
  await expect(cell(page, "Net Unique", 1)).toHaveText("-")
  await expect(total(page, "Searches executed")).toHaveText("4 of 5")

  await duplicates.fill("2.5")
  await expect(
    page.getByText("Enter a whole number of 0 or more.")
  ).toBeVisible()
  await expect(tooMany).toHaveCount(0)

  await duplicates.fill("7")
  await expect(
    page.getByText("Enter a whole number of 0 or more.")
  ).toHaveCount(0)
  await expect(duplicates).not.toHaveAttribute("aria-invalid", "true")
  await expect(total(page, "Unique records")).toHaveText("108")
  await keeps(project.id, SEARCH_STRATEGY, /"duplicates":7[,}]/)

  await page.reload()
  await expect(duplicates).toHaveValue("7")
  await expect(total(page, "Unique records")).toHaveText("108")
})

test("the funnel follows the dropped number and the saved searches, and nobody types in it", async ({
  page,
}) => {
  const { project, leader } = await makeReview()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SOURCE_SCREENING))
  await expect(total(page, "Sources decided")).toHaveText("10 of 10")
  await expect(total(page, "Records not accounted for")).toHaveText("0")

  for (const [name, ...holds] of [
    ["1. Identified", "134", "25", "50"],
    ["2. Deduplicated", "109", "100%", "100", "50"],
    ["3. Full-Text Assessed", "9", "8.3%", "1", "8"],
    ["4. Included in Synthesis", "8", "7.3%", "0", "8"],
  ] as const) {
    await expect(stage(page, name)).toContainText("Pass")

    for (const text of holds) {
      await expect(
        stage(page, name).getByText(text, { exact: true }).first()
      ).toBeVisible()
    }
  }

  await expect(
    page.getByRole("table", { name: FUNNEL }).locator("input, textarea, button")
  ).toHaveCount(0)

  await dropped(page).fill("96")
  await expect(total(page, "Records not accounted for")).toHaveText("3")
  await keeps(project.id, SOURCE_SCREENING, /"droppedUnlisted":96[,}]/)

  await page.goto(`${project.path}/phases/04C`)
  await expect(checkRow(page, "CHK-02")).toContainText(
    "The counts do not add up: 3 records are neither dropped nor listed."
  )
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  await page.goto(toolOf(project, SOURCE_SCREENING))
  await dropped(page).fill("-1")
  await expect(
    page.getByText("Enter a whole number of 0 or more.")
  ).toBeVisible()
  await expect(total(page, "Records not accounted for")).toHaveText("-")
  await dropped(page).fill("99")
  await expect(
    page.getByText("Enter a whole number of 0 or more.")
  ).toHaveCount(0)
  await keeps(project.id, SOURCE_SCREENING, /"droppedUnlisted":99[,}]/)

  await page.goto(toolOf(project, SEARCH_STRATEGY))
  await choose(page, "Query Status", 5, "Planned")
  await expect(total(page, "Unique records")).toHaveText("99")
  await keeps(project.id, SEARCH_STRATEGY, /"status":"Planned"/)

  await page.goto(toolOf(project, SOURCE_SCREENING))
  await expect(total(page, "Records not accounted for")).toHaveText("-10")
})

test("a source is decided with the keyboard alone, and an excluded one needs a reason", async ({
  page,
}) => {
  const { project, leader } = await makeReview()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SOURCE_SCREENING))
  await expect(cell(page, "Include?", 5)).toHaveText("Yes")

  await cell(page, "Stage Reached", 5).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("option", { name: "Included" })).toBeFocused()
  await page.keyboard.press("End")
  await expect(page.getByRole("option", { name: "Pending" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(cell(page, "Stage Reached", 5)).toHaveText("Pending")
  await expect(cell(page, "Stage Reached", 5)).toBeFocused()
  await expect(cell(page, "Include?", 5)).toHaveText("-")
  await expect(stage(page, "4. Included in Synthesis")).toContainText("Low")
  await keeps(project.id, SOURCE_SCREENING, /"stage":"Pending"/)

  await page.goto(`${project.path}/phases/04C`)
  await expect(checkRow(page, "CHK-03")).toContainText("Still pending: LIT-05.")

  await page.goto(toolOf(project, SOURCE_SCREENING))
  // No box to type a reason in until the source is excluded.
  await expect(cell(page, "Reason Excluded", 1)).toHaveCount(0)
  await choose(page, "Stage Reached", 1, "Excluded (Full)")
  await expect(cell(page, "Include?", 1)).toHaveText("-")
  await keeps(
    project.id,
    SOURCE_SCREENING,
    /"stage":"Excluded \(Full\)".*LIT-02/
  )

  await page.goto(`${project.path}/phases/04C`)
  await expect(checkRow(page, "CHK-03")).toContainText(
    "Not complete yet: LIT-01."
  )

  await page.goto(toolOf(project, SOURCE_SCREENING))
  await cell(page, "Reason Excluded", 1).press("Enter")

  const dialog = page.getByRole("dialog")

  await dialog.getByRole("textbox").fill("Wrong regime")
  await dialog.getByRole("button", { name: "Done" }).click()
  await expect(cell(page, "Reason Excluded", 1)).toBeFocused()
  await expect(cell(page, "Include?", 1)).toHaveText("No")
})

test("the supervisor reads both screens, and the limits say where they are used", async ({
  page,
}) => {
  const { project, supervisor } = await makeReview()

  await signIn(page, supervisor.email)

  for (const [toolId, name, row] of [
    [SEARCH_STRATEGY, "Records Found", "QRY-01"],
    [SOURCE_SCREENING, "Quality Tier", "LIT-01"],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(cell(page, name, 1)).toBeDisabled()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(
      page.getByRole("button", { name: `Comments on ${row}` })
    ).toBeVisible()
  }

  await page.goto(`${project.path}/limits`)

  for (const name of [
    "Minimum searches",
    "Minimum unique records",
    "Minimum included sources",
  ]) {
    await expect(page.getByRole("row").filter({ hasText: name })).toContainText(
      "Literature and earlier inventions"
    )
  }
})

test("on a phone each row is a card and nothing scrolls sideways", async ({
  page,
}) => {
  const { project, leader } = await makeReview()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of [SEARCH_STRATEGY, SOURCE_SCREENING]) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByRole("table").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
