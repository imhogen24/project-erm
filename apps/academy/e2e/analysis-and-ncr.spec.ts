import { ANALYSIS_AND_NCR, RAW_TEST_DATA } from "@/lib/tool-id"

import { addPicture, keepScenes } from "./support/canvas"
import { recordOf, setAnswers, sidewaysScroll, signIn } from "./support/data"
import { makeTestData } from "./support/test-data"
import { expect, test, type Locator, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

// Each project is taken through its first phases before the test starts.
test.describe.configure({ timeout: 120_000 })

const VERDICTS = "Hypothesis verification"

const EFFECTS = "Main effects"

const LOG = "Experimental anomaly & non-conformance (NCR) log"

const SUMMARY = "Phase summary"

const QUESTION = /^Did anything go wrong during the tests\?/

const PLOTS = "DOE main effects, interaction & residual normality plots"

const HAS_ONE = "The log below has a deviation."

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const row = (page: Page, name: string, id: string) =>
  table(page, name).getByRole("row").filter({ hasText: id })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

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

test("the verdicts follow a measurement, and a refuted idea can still be submitted", async ({
  page,
}) => {
  const { project, leader } = await makeTestData()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, ANALYSIS_AND_NCR))

  await expect(row(page, VERDICTS, "EXP-01")).toContainText("11.70 % WB")
  await expect(table(page, VERDICTS).getByText("Supported")).toHaveCount(4)
  await expect(total(page, "Hypotheses supported")).toHaveText("4 of 4")
  await expect(total(page, "Outcome")).toHaveText("Idea supported")
  await expect(row(page, EFFECTS, "FAC-01").first()).toContainText("-2.55")
  await expect(table(page, SUMMARY).getByText("Passed")).toHaveCount(5)

  await page.goto(toolOf(project, RAW_TEST_DATA))
  await table(page, "Measurements")
    .getByLabel("VAR-02 Mean, RUN-08", { exact: true })
    .fill("12.3")
  await keeps(project.id, RAW_TEST_DATA, /"RUN-08":\{"value":12\.3\}/)

  await page.goto(toolOf(project, ANALYSIS_AND_NCR))
  await expect(total(page, "Outcome")).toHaveText("Idea disproved")
  await expect(
    row(page, VERDICTS, "EXP-01").getByText("Refuted", { exact: true })
  ).toHaveAttribute("data-tone", "bad")

  await page.goto(`${project.path}/phases/04F`)
  await expect(row(page, "Checks", "CHK-06")).toContainText(
    "Refuted: EXP-01. Idea disproved."
  )
  await expect(row(page, "Checks", "CHK-06")).toContainText("Passed")
})

test("the question and the log agree, and their message goes once they do", async ({
  page,
}) => {
  const { project, leader } = await makeTestData()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, ANALYSIS_AND_NCR))

  const question = page.getByRole("combobox", { name: QUESTION })

  await pick(page, question, "No")
  await expect(page.getByText(HAS_ONE)).toBeVisible()
  await expect(question).toHaveAttribute("aria-invalid", "true")
  await pick(page, question, "Yes")
  await expect(page.getByText(HAS_ONE)).toHaveCount(0)

  const status = row(page, LOG, "NCR-01").getByRole("combobox", {
    name: /^Status/,
  })

  await pick(page, status, "In Review")
  await expect(total(page, "NCRs closed")).toHaveText("2 of 3")
  await expect(table(page, SUMMARY).getByText("Failed")).toHaveCount(1)
  await keeps(project.id, ANALYSIS_AND_NCR, /"status":"In Review"/)

  await page.goto(`${project.path}/phases/04F`)
  await expect(row(page, "Checks", "CHK-07")).toContainText(
    "Not closed: NCR-01."
  )
  await page.goto(toolOf(project, ANALYSIS_AND_NCR))

  // Each removed with the keyboard, which goes on at the next Remove, then at Add row.
  for (const id of ["NCR-01", "NCR-02", "NCR-03"]) {
    const remove = page.getByRole("button", {
      name: `Remove ${id}`,
      exact: true,
    })

    await remove.focus()
    await page.keyboard.press("Enter")
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^Remove/ })
      .press("Enter")
    await expect(remove).toHaveCount(0)
    await expect(page.locator("main").locator(":focus")).toHaveCount(1)
  }

  await expect(page.getByText("Add the deviation below.")).toBeVisible()
  await pick(page, question, "No")
  await expect(page.getByText("Add the deviation below.")).toHaveCount(0)
  await expect(total(page, "NCRs closed")).toHaveText("None")
  await keeps(
    project.id,
    ANALYSIS_AND_NCR,
    /^(?!.*NCR-01).*"anyDeviation":"No"/
  )
})

test("a deviation names a run, a check and an instrument", async ({ page }) => {
  const { project, leader } = await makeTestData()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, ANALYSIS_AND_NCR))

  await row(page, LOG, "NCR-01")
    .getByRole("button", { name: /^Affected Run/ })
    .click()

  for (const name of [/^RUN-08/, /^PRE-02/, /^INS-03/]) {
    await page.getByRole("checkbox", { name }).click()
  }

  await page.keyboard.press("Escape")
  await keeps(
    project.id,
    ANALYSIS_AND_NCR,
    /"affected":"RUN-02, RUN-08, PRE-02, INS-03"/
  )
})

test("a picture of the plots is added, kept and opened again", async ({
  page,
}) => {
  const { project, leader } = await makeTestData()

  await setAnswers(project.id, ANALYSIS_AND_NCR, { plots: null })
  await standInForUploadThing(page, leader.id, project.id)

  const { pictures } = await keepScenes(page)

  await signIn(page, leader.email)
  await page.goto(`${project.path}/phases/04F`)
  await expect(row(page, "Screens", "Analysis & NCR Report")).toContainText(
    "1 answer"
  )
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  await page.goto(toolOf(project, ANALYSIS_AND_NCR))
  await page.getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog", { name: PLOTS })

  await addPicture(page, dialog)
  await keeps(project.id, ANALYSIS_AND_NCR, /"plots":\{/)
  await expect.poll(pictures).toBe(1)

  await page.reload()
  await page.getByRole("button", { name: `Edit ${PLOTS}` }).click()
  await addPicture(page, dialog, 500)
  await expect.poll(pictures).toBe(2)
})

test("the supervisor finds nothing to type in", async ({ page }) => {
  const { project, supervisor } = await makeTestData()

  await signIn(page, supervisor.email)
  await page.goto(toolOf(project, ANALYSIS_AND_NCR))
  await expect(total(page, "Outcome")).toHaveText("Idea supported")
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: /^(Edit|Remove)/ })
  ).toHaveCount(0)
  await expect(
    page.locator("main").getByRole("combobox").and(page.locator(":enabled"))
  ).toHaveCount(0)
  await expect(
    table(page, LOG).getByRole("textbox").and(page.locator(":enabled"))
  ).toHaveCount(0)
})

for (const colorScheme of ["light", "dark"] as const) {
  test(`the screen fits a phone in ${colorScheme}`, async ({ page }) => {
    const { project, leader } = await makeTestData()

    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 375, height: 812 })
    await signIn(page, leader.email)
    await page.goto(toolOf(project, ANALYSIS_AND_NCR))
    await expect(total(page, "Outcome")).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  })
}
