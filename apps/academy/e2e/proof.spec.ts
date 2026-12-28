import { PRE_TRIAL, PROOF_AND_BOUNDARY, RIG_AND_BOM } from "@/lib/tool-id"

import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { makeProof } from "./support/proof"
import { expect, test, type Locator, type Page } from "./support/test"

// Each project is taken through its first phases before the test starts.
test.describe.configure({ timeout: 120_000 })

const BOUNDARIES = "Breadboard vs. prototype scope boundary"

const CRITERIA = "Measurable demonstration criteria"

const SUBSYSTEMS = "Minimum functional architecture"

const PARTS = "Proof-of-concept bill of materials"

const INSPECTIONS = "Pre-trial inspection checklist"

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ hasText: id })
    .first()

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

test("scope creep and a target off its own limit show at once, and go once corrected", async ({
  page,
}) => {
  const { project, leader } = await makeProof()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROOF_AND_BOUNDARY))

  await expect(total(page, "Boundaries locked")).toHaveText("5 of 5")
  await expect(total(page, "Creep flags")).toHaveText("0")
  await expect(total(page, "Criteria locked")).toHaveText("5 of 5")

  const aim = row(page, CRITERIA, "DEM-02").getByLabel(/^Target Value/)
  const off = page.getByText("The target does not meet its own limit.")

  await aim.fill("13")
  await expect(off).toBeVisible()
  await expect(aim).toHaveAttribute("aria-invalid", "true")
  await expect(total(page, "Criteria locked")).toHaveText("4 of 5")
  await aim.fill("12.5")
  await expect(off).toHaveCount(0)
  await expect(total(page, "Criteria locked")).toHaveText("5 of 5")

  // The gaps of phase 5 and the hypotheses of phase 6, in one list.
  await row(page, CRITERIA, "DEM-02")
    .getByRole("button", { name: /Linked 04E\/04F Ref/ })
    .click()

  await expect(page.getByRole("checkbox", { name: /^GAP-F03/ })).toBeVisible()
  await expect(page.getByRole("checkbox", { name: /^EXP-01/ })).toBeChecked()
  await page.getByRole("checkbox", { name: /^GAP-F03/ }).click()
  await page.keyboard.press("Escape")
  await keeps(
    project.id,
    PROOF_AND_BOUNDARY,
    /"refs":"[^"]*GAP-F03[^"]*EXP|"refs":"EXP-01, GAP-F03"/
  )

  await pick(
    page,
    row(page, BOUNDARIES, "BND-P03").getByRole("combobox", {
      name: /^Scope Creep/,
    }),
    "Yes"
  )
  await expect(total(page, "Creep flags")).toHaveText("1")
  await keeps(project.id, PROOF_AND_BOUNDARY, /"creep":"Yes"/)

  await page.goto(`${project.path}/phases/04G`)
  await expect(row(page, "Checks", "CHK-01")).toContainText(
    "Not settled yet: BND-P03."
  )
})

test("the rig stays under its budget and at TRL 4", async ({ page }) => {
  const { project, leader } = await makeProof()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, RIG_AND_BOM))

  await expect(
    page.getByText("Benchtop PoC architecture schematic", { exact: false })
  ).toBeVisible()
  await expect(total(page, "Total PoC cost")).toHaveText("GHS 11,800")
  await expect(total(page, "Budget cap")).toHaveText("GHS 12,500")
  await expect(total(page, "Left under the cap")).toHaveText("GHS 700 left")

  const cost = row(page, PARTS, "POC-01").getByLabel(/^Unit Cost/)

  const line = row(page, PARTS, "POC-01").getByLabel(/^Total Cost/)

  await expect(line).toHaveValue("1,850")
  // Nobody types a total.
  await expect(line).toHaveAttribute("readonly", "")
  await cost.fill("2551")
  await expect(line).toHaveValue("2,551")
  await expect(total(page, "Total PoC cost")).toHaveText("GHS 12,501")
  await expect(total(page, "Left under the cap")).toHaveText("GHS 1 over")

  const trl = row(page, SUBSYSTEMS, "ARC-01").getByLabel(/^Target TRL/)
  const most = page.getByText("A bench-top rig shows at most TRL 4.")

  await trl.fill("5")
  await expect(most).toBeVisible()
  await expect(trl).toHaveAttribute("aria-invalid", "true")
  await trl.fill("4")
  await expect(most).toHaveCount(0)
  await keeps(project.id, RIG_AND_BOM, /"unitCost":2551/)

  await page.goto(`${project.path}/phases/04G`)
  await expect(row(page, "Checks", "CHK-05")).toContainText(
    "The rig costs GHS 12,501, GHS 1 over the PoC budget."
  )
})

test("an inspection on hold, or an instrument out of its calibration, holds the trials", async ({
  page,
}) => {
  const { project, leader } = await makeProof()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PRE_TRIAL))

  await expect(total(page, "Inspections cleared")).toHaveText("6 of 6")
  await expect(total(page, "Trials")).toHaveText("Cleared for trials")

  const result = row(page, INSPECTIONS, "INSP-03").getByRole("combobox", {
    name: /^Result/,
  })

  await pick(page, result, "Pending")
  await expect(row(page, INSPECTIONS, "INSP-03")).toContainText("Hold")
  await expect(total(page, "Inspections cleared")).toHaveText("5 of 6")
  await expect(total(page, "Trials")).toHaveText(
    "Hold trial execution. Not cleared: INSP-03."
  )
  await pick(page, result, "Pass")
  await expect(total(page, "Trials")).toHaveText("Cleared for trials")

  // Without its instruments, a sensor calibration says so under the cell.
  const domain = row(page, INSPECTIONS, "INSP-01").getByRole("combobox", {
    name: /^Inspection Domain/,
  })

  const needed = page.getByText("Pick the instruments that were checked.")

  await pick(page, domain, "Sensor Calibration")
  await expect(needed).toBeVisible()
  await expect(total(page, "Trials")).toContainText(
    "No inspection for: Structure & Sealing."
  )
  await pick(page, domain, "Structure & Sealing")
  await expect(needed).toHaveCount(0)
  await expect(total(page, "Trials")).toHaveText("Cleared for trials")
})

test("the longest inspection domain is read in full, also on a phone", async ({
  page,
}) => {
  const { project, leader } = await makeProof()

  await signIn(page, leader.email)

  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(toolOf(project, PRE_TRIAL))

    const chosen = row(page, INSPECTIONS, "INSP-02")
      .getByRole("combobox", { name: /^Inspection Domain/ })
      .locator('[data-slot="select-value"]')

    await expect(chosen).toHaveText("High-Temperature Insulation & Guarding")
    expect(
      await chosen.evaluate(
        (value) =>
          value.scrollWidth <= value.clientWidth &&
          value.scrollHeight <= value.clientHeight
      )
    ).toBe(true)
    expect(await sidewaysScroll(page)).toBe(0)
  }
})

test("the supervisor reads the three screens and changes nothing, also on a phone", async ({
  page,
}) => {
  const { project, supervisor } = await makeProof()

  await page.setViewportSize({ width: 375, height: 800 })
  await signIn(page, supervisor.email)

  for (const [toolId, name, says] of [
    [PROOF_AND_BOUNDARY, "Criteria locked", "5 of 5"],
    [RIG_AND_BOM, "Left under the cap", "GHS 700 left"],
    [PRE_TRIAL, "Trials", "Cleared for trials"],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(total(page, name)).toHaveText(says)
    await expect(page.getByRole("button", { name: /^Add row/ })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0)
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
