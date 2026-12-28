import {
  CRITERIA_AND_WEIGHTS,
  NORMALIZED_MCDA,
  SENSITIVITY_AND_GAPS,
  TECH_REGISTRY,
} from "@/lib/tool-id"

import { makeRankedComparison } from "./support/comparison"
import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { expect, test, type Page } from "./support/test"

const MATRIX = "Normalized MCDA matrix"

const SCENARIOS = "Scores in each scenario"

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const line = (page: Page, table: string, name: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ hasText: name })

const checkRow = (page: Page, id: string) => line(page, "Checks", id)

async function choose(page: Page, name: string, row: number, option: RegExp) {
  await cell(page, name, row).click()
  await page.getByRole("option", { name: option }).click()
}

const keeps = (projectId: string, toolId: string, text: string) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toContain(text)

test("ranks the options, and nobody types in the matrix", async ({ page }) => {
  test.slow()

  const { project, leader } = await makeRankedComparison()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, NORMALIZED_MCDA))

  await expect(
    page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("link", { name: /& (Weights|Market|Chart|Gaps)/ })
  ).toHaveText([/Criteria/, /Tech/, /Normalized MCDA/, /Sensitivity/])

  await expect(
    line(page, MATRIX, "Weighted total").getByRole("cell")
  ).toHaveText(["100.0%", "2.85", "3.47", "4.51", "2.80", "2.99"])
  await expect(line(page, MATRIX, "Rank").getByRole("cell")).toHaveText([
    "4",
    "2",
    "1",
    "5",
    "3",
  ])
  await expect(line(page, MATRIX, "CRT-01")).toContainText("25.0%")
  await expect(
    page.getByRole("table", { name: MATRIX }).getByRole("textbox")
  ).toHaveCount(0)
  await expect(total(page, "Winner")).toHaveText("ALT-03 Hybrid, 4.51")

  // The hidden table of the chart has a row for its header and one for each bar.
  const chart = page.getByRole("figure", {
    name: "Weighted total of each option",
  })

  await expect(chart.locator("tbody tr")).toHaveCount(5)

  // A mistake says so in both rows, and goes once it is corrected.
  const twice = page.getByText("ALT-03 is already in another row.")

  await choose(page, "Alternative", 2, /^ALT-03/)
  await expect(twice).toHaveCount(2)
  await choose(page, "Alternative", 2, /^ALT-02/)
  await expect(twice).toHaveCount(0)

  await choose(page, "Feeds Feasibility?", 2, /Top Candidate/)
  await keeps(project.id, NORMALIZED_MCDA, '"alternative":"ALT-02"')
  await expect
    .poll(
      async () =>
        JSON.stringify(
          (await recordOf(project.id, NORMALIZED_MCDA))?.payload
        ).split("Top Candidate").length,
      { timeout: 15_000 }
    )
    .toBe(3)
  await page.goto(`${project.path}/phases/04D`)
  await expect(checkRow(page, "CHK-03")).toContainText(
    "Only the winner can be the top candidate. Change TRD-02."
  )

  // An option that is left out has no score, no bar and no trade-off.
  await page.goto(toolOf(project, TECH_REGISTRY))
  await choose(page, "Included?", 4, /^No$/)
  await keeps(project.id, TECH_REGISTRY, '"included":"No"')
  await page.goto(toolOf(project, NORMALIZED_MCDA))
  await expect(
    line(page, MATRIX, "Weighted total").getByRole("cell")
  ).toHaveText(["100.0%", "2.30", "2.85", "4.72", "-", "2.75"])
  await expect(chart.locator("tbody tr")).toHaveCount(4)
  await expect(page.getByText("ALT-04 is not one of the options")).toBeVisible()
})

test("shows whether the winner holds, and stops one that does not", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeRankedComparison()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SENSITIVITY_AND_GAPS))

  await expect(total(page, "Same winner")).toHaveText("3 of 3")
  await expect(total(page, "Result")).toHaveText("Robust winner")
  await expect(line(page, SCENARIOS, "ALT-03").getByRole("cell")).toHaveText([
    "ALT-03",
    "Hybrid",
    "4.51",
    "4.37",
    "4.56",
    "4.53",
  ])

  const same = page.getByText(
    "Pick another criterion than under More Weight On."
  )

  await choose(page, "Less Weight On", 1, /^CRT-04/)
  await expect(same).toBeVisible()
  await expect(total(page, "Same winner")).toHaveText("2 of 3")
  await choose(page, "Less Weight On", 1, /^CRT-02/)
  await expect(same).toHaveCount(0)

  // A new scenario is in the grid before it is saved.
  await page.getByRole("button", { name: "Add row" }).first().click()
  await cell(page, "Weighting Sensitivity Scenario", 4).fill("Quality first")
  await choose(page, "More Weight On", 4, /^CRT-03/)
  await choose(page, "Less Weight On", 4, /^CRT-02/)
  await expect(
    page.getByRole("columnheader", { name: "SEN-04 Quality first" })
  ).toBeVisible()
  await expect(total(page, "Same winner")).toHaveText("4 of 4")
  await page.getByRole("button", { name: /^Remove .*SEN-04/ }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(total(page, "Same winner")).toHaveText("3 of 3")
  await expect(page.locator(":focus")).toHaveAccessibleName(/^Remove .*SEN-03/)

  await cell(page, "Routed Phase", 4).click()
  await expect(page.getByRole("option")).toHaveText([/^P5 /, /^P6 /, /^P7 /])
  await page.keyboard.press("Escape")

  await choose(page, "Status", 4, /^Open$/)
  await expect(total(page, "Gaps routed or closed")).toHaveText("3 of 4")
  await keeps(project.id, SENSITIVITY_AND_GAPS, '"status":"Open"')
  await page.goto(`${project.path}/phases/04D`)
  await expect(checkRow(page, "CHK-05")).toContainText(
    "Not settled yet: GAP-B04."
  )

  await page.goto(toolOf(project, CRITERIA_AND_WEIGHTS))

  for (const [index, weight] of [10, 10, 10, 52, 10, 8].entries()) {
    await cell(page, "MCDA Weight", index + 1).fill(String(weight))
  }

  await keeps(project.id, CRITERIA_AND_WEIGHTS, '"weight":52')
  await keeps(project.id, CRITERIA_AND_WEIGHTS, '"weight":8')
  await page.goto(toolOf(project, SENSITIVITY_AND_GAPS))
  await expect(total(page, "Base winner")).toHaveText("ALT-03 Hybrid")
  await expect(total(page, "Same winner")).toHaveText("2 of 3")
  await expect(total(page, "Result")).toHaveText("Sensitive to weights")
  await page.goto(`${project.path}/phases/04D`)
  await expect(checkRow(page, "CHK-04")).toContainText(
    "The winner changes: SEN-01."
  )
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()
})

test("the supervisor types nothing here, and sets how much weight moves", async ({
  page,
}) => {
  const { project, supervisor } = await makeRankedComparison()

  await signIn(page, supervisor.email)

  for (const [toolId, name] of [
    [NORMALIZED_MCDA, "Primary Advantage"],
    [SENSITIVITY_AND_GAPS, "Weighting Sensitivity Scenario"],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(cell(page, name, 1)).toBeDisabled()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  }

  await page.goto(`${project.path}/limits`)

  const limit = page.getByRole("row").filter({ hasText: "Sensitivity shift" })

  await expect(limit).toContainText("P4 Compare technologies")
  await limit.getByRole("button", { name: "Change" }).click()

  const dialog = page.getByRole("dialog")

  await dialog.getByLabel("Value").fill("15")
  await dialog.getByLabel("Why").fill("The class tests more.")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)
  await page.goto(toolOf(project, SENSITIVITY_AND_GAPS))
  await expect(
    page.getByText("CRT-05 weighs 10.0%, so 15% cannot be taken off.")
  ).toBeVisible()
})

test("on a phone each grid shows one item at a time, by keyboard too", async ({
  page,
}) => {
  const { project, leader } = await makeRankedComparison()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const [toolId, name, button, shown] of [
    [NORMALIZED_MCDA, MATRIX, "ALT-03", "4.51"],
    [SENSITIVITY_AND_GAPS, SCENARIOS, "SEN-02", "4.56"],
  ] as const) {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })
      await page.goto(toolOf(project, toolId))

      const grid = page.getByRole("group", { name, exact: true })

      await expect(grid).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
      await expect(grid.getByText(shown)).toHaveCount(1)
      await expect(grid.getByText(shown)).toBeHidden()
      await grid.getByRole("button", { name: button, exact: true }).focus()
      await page.keyboard.press("Enter")
      await expect(grid.getByText(shown).filter({ visible: true })).toHaveCount(
        1
      )
      // The row's own worked-out column is in its card.
      await expect(
        grid
          .getByRole("listitem")
          .first()
          .getByText(toolId === NORMALIZED_MCDA ? "25.0%" : "2.85")
      ).toBeVisible()
    }
  }
})
