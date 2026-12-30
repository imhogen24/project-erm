import { putOnPlan, sidewaysScroll, signIn } from "./support/data"
import {
  makeLooseInstructions,
  makeOpenHazardLine,
  makeSmallMotorLine,
} from "./support/line-ai"
import { expect, test, type Page } from "./support/test"

test.describe.configure({ timeout: 150_000 })

const box = (page: Page) =>
  page.getByRole("region", { name: /^AI suggestions, \d+$/ })

const waits = (page: Page, count: number) =>
  expect(
    page.getByRole("heading", { name: `AI suggestions, ${count}`, exact: true })
  ).toBeVisible()

const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check with AI", exact: true })

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const hasNoHelper = async (page: Page, path: string, name: RegExp) => {
  await page.goto(path)
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible()
  await expect(checkButton(page)).toHaveCount(0)
}

async function check(page: Page) {
  await checkButton(page).focus()
  await page.keyboard.press("Enter")

  const dialog = page.getByRole("dialog", { name: "Check with AI" })

  await dialog.getByRole("button", { name: "Check", exact: true }).focus()
  await page.keyboard.press("Enter")
  await expect(dialog).toBeHidden({ timeout: 20_000 })
}

test("Equipment Schedule compares the motors with the balance as they are typed", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeSmallMotorLine()
  const tools = `${project.path}/tools`

  await signIn(page, leader.email)
  await page.goto(`${tools}/03D-P4.1`)
  await waits(page, 3)
  await expect(checkButton(page)).toBeVisible()
  await expect(box(page)).toContainText(
    "UOP-01 has 3 kW of machines. The energy balance gives it 4.5 kW."
  )
  await expect(box(page)).toContainText(
    "The peak case evaporates 244.732 kg/hr."
  )

  await row(page, "Master process equipment schedule", "EQ-01")
    .getByLabel("Unit Power (kW)")
    .fill("4.5")
  await waits(page, 2)
  await expect(box(page)).not.toContainText("UOP-01 has")

  await page.goto(`${tools}/03D-P4.2`)
  await waits(page, 1)
  await expect(box(page)).toContainText("Give the diameter of each connection.")
  await hasNoHelper(page, `${tools}/03D-P4.3`, /Site Utility Balance/)

  await putOnPlan(project.workspace.id, "capstone_pro")
  await hasNoHelper(page, `${tools}/03D-P4.1`, /Equipment Schedule/)

  await signIn(page, supervisor.email)
  await page.goto(`${tools}/03D-P4.2`)
  await waits(page, 1)
  await expect(box(page).getByRole("button")).toHaveCount(0)
})

test("HAZOP Risk Matrix lets a hazard go at a lower risk, and Instrument & P&ID a rating", async ({
  page,
}) => {
  const { project, leader } = await makeOpenHazardLine()
  const tools = `${project.path}/tools`

  await signIn(page, leader.email)
  await page.goto(`${tools}/03E-P5.3`)
  await waits(page, 2)
  await expect(box(page)).toContainText(
    "HAZ-06 still has a risk of 10. It must be 9 or less."
  )
  await expect(box(page)).toContainText("Add a safeguard that works without")

  const hazards = "Node-by-node HAZOP deviation register"

  // Where puts the keyboard in the safeguard.
  await box(page)
    .getByRole("button", { name: /^HAZ-06, / })
    .press("Enter")
  await expect(
    row(page, hazards, "HAZ-06").getByLabel(
      "Independent Safeguard / Mitigation"
    )
  ).toBeFocused()

  await row(page, hazards, "HAZ-06").getByLabel("Res L").press("Enter")
  await page.getByRole("option", { name: /^1/ }).press("Enter")
  await waits(page, 1)
  await check(page)
  await waits(page, 2)
  await expect(box(page)).toContainText("HAZ-06 is not closed.")

  await page.goto(`${tools}/03E-P5.2`)
  await expect(box(page)).toContainText("Tag that does not match")
  await expect(box(page)).toContainText("Not tight enough for washing")
  await row(page, "ISA-5.1 master instrument & control index", "INS-05")
    .getByLabel("IP Rating")
    .fill("IP65")
  await expect(box(page)).not.toContainText("Not tight enough for washing")
  await hasNoHelper(page, `${tools}/03E-P5.1`, /Control & Limits/)
})

test("Standard work has its notes on a phone in the dark, and HAZ-06 goes once it is named", async ({
  page,
}) => {
  const { project, leader } = await makeLooseInstructions()
  const tools = `${project.path}/tools`

  await signIn(page, leader.email)
  await page.emulateMedia({ colorScheme: "dark" })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(`${tools}/03G-P7.1`)
  await waits(page, 2)
  await expect(box(page)).toContainText("trim well")
  expect(await sidewaysScroll(page)).toBe(0)

  // The keyboard alone: the next entry gets the focus.
  await box(page)
    .getByRole("button", { name: /Dismiss: Missing number/ })
    .press("Enter")
  await waits(page, 1)
  await box(page)
    .getByRole("button", { name: /Dismiss: Vague word/ })
    .press("Enter")
  await expect(box(page)).toHaveCount(0)

  await page.goto(`${tools}/03G-P7.2`)
  await waits(page, 2)
  await expect(box(page)).toContainText("No safety check names HAZ-06.")
  expect(await sidewaysScroll(page)).toBe(0)

  await page.setViewportSize({ width: 1280, height: 900 })
  await page.emulateMedia({ colorScheme: "light" })
  await row(page, "Pre-start, PPE & LOTO safety matrix", "SAF-05")
    .getByRole("button", { name: /HAZOP Ref/ })
    .click()
  await page.getByRole("checkbox", { name: /^HAZ-06/ }).click()
  await page.keyboard.press("Escape")
  await waits(page, 1)
  await expect(box(page)).not.toContainText("HAZ-06")
  await hasNoHelper(page, `${tools}/03G-P7.3`, /SOP Review & Release/)
})
