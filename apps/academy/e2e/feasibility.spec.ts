import { z } from "zod"

import {
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import { feasibilityAnswers } from "@/scripts/db/seed-feasibility"

import {
  openFeasibility,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

// The three screens with the sheet's rows, but for the picks of earlier phases.
async function makeStudy() {
  const made = await openFeasibility()

  for (const { toolId, values } of feasibilityAnswers(
    "Conditionally Feasible",
    "SOL-01 meets CAPEX and payback, with gaps routed to P6 and P7."
  )) {
    if (toolId !== RISK_AND_GO_NO_GO) {
      await saveAs(made.leader, made.project.id, toolId, values)
    }
  }

  return made
}

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const checkRow = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Checks" })
    .getByRole("row")
    .filter({ hasText: id })

const costRow = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "CAPEX/OPEX payback comparison" })
    .getByRole("row")
    .filter({ hasText: id })

async function choose(page: Page, name: string, row: number, option: string) {
  await cell(page, name, row).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

const keeps = (projectId: string, toolId: string, text: string) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toContain(text)

const costsIn = z.object({
  costs: z.array(z.object({ id: z.string(), fuel: z.number() })),
})

// The fuel cost of SOL-01 as it is saved. SOL-03 has 195 from the start.
const keepsFuel = (projectId: string, fuel: number) =>
  expect
    .poll(
      async () =>
        costsIn
          .parse((await recordOf(projectId, TRADE_STUDY_AND_SUPPLY))?.payload)
          .costs.find(({ id }) => id === "SOL-01")?.fuel,
      { timeout: 15_000 }
    )
    .toBe(fuel)

test("counts the requirements, and takes one Primary and one Baseline", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeStudy()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, REQS_AND_CONSTRAINTS))

  await expect(
    page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", {
      name: /Req & Constraints|Subsystems & TRL|Trade Study & Supply/,
    })
  ).toHaveText([
    /Req & Constraints/,
    /Subsystems & TRL/,
    /Trade Study & Supply/,
  ])
  await expect(total(page, "Met or conditional")).toHaveText("6 of 6")
  await expect(total(page, "Blockers")).toHaveText("0")

  await choose(page, "Prelim Status", 4, "Not Met")
  await choose(page, "Hard Blocker?", 4, "Yes")
  await expect(total(page, "Met or conditional")).toHaveText("5 of 6")
  await expect(total(page, "Blockers")).toHaveText("1")

  const second = page.getByText("Only one approach can be Primary.")

  await choose(page, "Selected?", 2, "Primary")
  await expect(second).toHaveCount(1)
  // The last thing that was picked, so all before it is saved too.
  await expect
    .poll(
      async () =>
        JSON.stringify(
          (await recordOf(project.id, REQS_AND_CONSTRAINTS))?.payload
        ).split('"selected":"Primary"').length - 1,
      { timeout: 15_000 }
    )
    .toBe(2)
  await page.goto(`${project.path}/phases/04E`)
  await expect(checkRow(page, "CHK-01")).toContainText(
    "Pick one approach as Primary."
  )

  await page.goto(toolOf(project, REQS_AND_CONSTRAINTS))
  await expect(total(page, "Blockers")).toHaveText("1")
  await expect(second).toBeVisible()
  await choose(page, "Selected?", 2, "Fallback")
  await expect(second).toHaveCount(0)

  const zero = page.getByText("This must be more than 0.")

  await cell(page, "CAPEX Est (GHS)", 1).fill("0")
  await expect(zero).toBeVisible()
  await cell(page, "CAPEX Est (GHS)", 1).fill("245000")
  await expect(zero).toHaveCount(0)
})

test("averages the levels, and refuses one that is none", async ({ page }) => {
  const { project, leader } = await makeStudy()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, SUBSYSTEMS_AND_TRL))

  await expect(
    page.getByText("SOL-01 Hybrid Solar-Thermal + Biomass Gasifier")
  ).toBeVisible()
  await expect(total(page, "Average current TRL")).toHaveText("5.50")
  await expect(total(page, "Average target TRL")).toHaveText("6.67")
  await expect(total(page, "Subsystems with a gap")).toHaveText("6 of 6")
  await expect(total(page, "Gaps routed or closed")).toHaveText("4 of 4")
  await expect(cell(page, "TRL Gap", 2)).toHaveText("2")

  const wrong = page.getByText("Enter a whole number from 1 to 9.")
  const below = page.getByText("The target cannot be below the current TRL.")

  await cell(page, "Current TRL", 1).fill("10")
  await expect(wrong).toBeVisible()
  await expect(total(page, "Average current TRL")).toHaveText("5.40")
  await cell(page, "Current TRL", 1).fill("8")
  await expect(wrong).toHaveCount(0)
  await expect(below).toBeVisible()
  await cell(page, "Current TRL", 1).fill("6")
  await expect(below).toHaveCount(0)
  await expect(total(page, "Average current TRL")).toHaveText("5.50")
})

test("shows what each approach saves, and follows a new one", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeStudy()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, TRADE_STUDY_AND_SUPPLY))

  await expect(costRow(page, "SOL-01")).toContainText("328,800")
  await expect(costRow(page, "SOL-02")).toContainText("247,200")
  await expect(costRow(page, "SOL-01")).toContainText("0.75")
  await expect(total(page, "Readiness passed")).toHaveText("5 of 5")

  const chart = page.getByRole("figure", {
    name: "CAPEX and annual OPEX of each approach",
  })

  await expect(chart).toContainText("SOL-03")
  await expect(chart).toContainText("468,000")

  const fuel = cell(page, "Fuel OPEX (GHS/t)", 1)

  await fuel.fill("195")
  await expect(costRow(page, "SOL-01")).toContainText("Never")
  await keepsFuel(project.id, 195)
  await page.reload()
  await expect(fuel).toHaveValue("195")
  await expect(costRow(page, "SOL-01")).toContainText("Never")
  await fuel.fill("58")
  await expect(costRow(page, "SOL-01")).toContainText("328,800")
  await keepsFuel(project.id, 58)

  await page.goto(`${project.path}/phases/04E`)

  for (const id of ["CHK-01", "CHK-02", "CHK-03"]) {
    await expect(checkRow(page, id)).toContainText("Passed")
  }

  await page.goto(toolOf(project, REQS_AND_CONSTRAINTS))
  await page.getByRole("button", { name: "Add row" }).last().click()
  await cell(page, "Candidate Concept", 4).fill("Electric Heat-Pump Dryer")
  await keeps(project.id, REQS_AND_CONSTRAINTS, "Electric Heat-Pump Dryer")

  await page.goto(`${project.path}/phases/04E`)
  await expect(checkRow(page, "CHK-03")).toContainText(
    "Fuel cost missing: SOL-04."
  )
  await page.goto(toolOf(project, TRADE_STUDY_AND_SUPPLY))
  await expect(costRow(page, "SOL-04")).toContainText(
    "Electric Heat-Pump Dryer"
  )

  await page.goto(toolOf(project, REQS_AND_CONSTRAINTS))
  await page.getByRole("button", { name: /^Remove .*SOL-04/ }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(page.locator(":focus")).toHaveAccessibleName(/^Remove .*SOL-03/)
  await expect
    .poll(
      async () =>
        JSON.stringify(
          (await recordOf(project.id, REQS_AND_CONSTRAINTS))?.payload
        ),
      { timeout: 15_000 }
    )
    .not.toContain("SOL-04")
  await page.goto(toolOf(project, TRADE_STUDY_AND_SUPPLY))
  await expect(costRow(page, "SOL-04")).toHaveCount(0)
  await expect(costRow(page, "SOL-01")).toContainText("328,800")
})

test("the supervisor types nothing here, and sets the ceiling", async ({
  page,
}) => {
  const { project, supervisor } = await makeStudy()

  await signIn(page, supervisor.email)

  for (const [toolId, names] of [
    [REQS_AND_CONSTRAINTS, ["Verification Method", "Selected?"]],
    [SUBSYSTEMS_AND_TRL, ["Current TRL", "Status"]],
    [TRADE_STUDY_AND_SUPPLY, ["Fuel OPEX (GHS/t)", "Risk Level"]],
  ] as const) {
    await page.goto(toolOf(project, toolId))

    for (const name of names) {
      await expect(cell(page, name, 1)).toBeDisabled()
    }

    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  }

  await page.goto(`${project.path}/limits`)

  const ceiling = page
    .getByRole("table", { name: "Limits of this project" })
    .getByRole("row")
    .filter({ hasText: "CAPEX ceiling" })

  await expect(ceiling).toContainText("Not set")
  await ceiling.getByRole("button", { name: /Change/ }).click()

  const dialog = page.getByRole("dialog")

  await dialog.getByLabel("Value").fill("200000")
  await dialog.getByLabel("Why").fill("What the cooperative can borrow.")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(ceiling).toContainText("200,000")

  await page.goto(toolOf(project, TRADE_STUDY_AND_SUPPLY))
  await expect(costRow(page, "SOL-01")).toContainText("45,000")
  await expect(costRow(page, "SOL-01")).toContainText("No")
  await expect(costRow(page, "SOL-02")).toContainText("-15,000")
})

test("on a phone nothing scrolls sideways", async ({ page }) => {
  const { project, leader } = await makeStudy()

  await page.setViewportSize({ width: 375, height: 800 })
  await signIn(page, leader.email)

  for (const toolId of [
    REQS_AND_CONSTRAINTS,
    SUBSYSTEMS_AND_TRL,
    TRADE_STUDY_AND_SUPPLY,
  ]) {
    await page.goto(toolOf(project, toolId))
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  }
})

test("a new screen opens with nothing wrong, and a mistake goes once it is corrected", async ({
  page,
}) => {
  const { project, leader } = await openFeasibility()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, TRADE_STUDY_AND_SUPPLY))

  await expect(cell(page, "Readiness Dimension", 5)).toBeVisible()
  await expect(cell(page, "Readiness Dimension", 6)).toHaveCount(0)
  await expect(cell(page, "Gate", 1)).toHaveText("-")
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0)
  await expect(page.getByText("No numbers to draw yet")).toBeVisible()

  await cell(page, "Readiness Dimension", 1).fill("Local Fabrication")
  await expect(cell(page, "Gate", 1)).toHaveText("Fail")
  await choose(page, "Verified Status", 1, "Conditional")
  await expect(cell(page, "Gate", 1)).toHaveText("Pass")

  const capacity = page.getByLabel(/^Target Capacity/)
  const wrong = page.getByText("This must be more than 0.")

  await capacity.fill("0")
  await expect(wrong).toBeVisible()
  await expect(capacity).toHaveAttribute("aria-invalid", "true")
  await capacity.fill("2400")
  await expect(wrong).toHaveCount(0)
})
