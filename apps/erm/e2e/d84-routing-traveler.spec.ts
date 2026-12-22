import { expect, test, type Page } from "@playwright/test"

import { pickDate } from "./support/pick-date"
import {
  addRecord,
  giveRoles,
  makePerson,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

const QC_REQUIRED =
  "Did this batch require a mandatory D8.5 In-Process QC check before Stage 6 (Coating)?"

// A Tier 1 project with D7.7 locked, so Workbook 8 and D8.4 are open. Its
// Workshop Supervisor and a technician.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const ws = await makeQualified(`Daniel ${tag()}`, ["WS"])
  const joseph = await makePerson(`Joseph ${tag()}`)

  await giveRoles(ws.id, project.id, ["WS"])
  await giveRoles(joseph.id, project.id, ["T"])
  await addRecord(project.id, "D7.7", "locked")

  return { project, ws, joseph }
}

async function choose(page: Page, label: string, option: string, exact = true) {
  await page.getByLabel(label, { exact }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

async function startBatch(page: Page, name: string) {
  await page.getByRole("button", { name: "New Batch" }).click()
  await page.getByLabel("Batch / Assembly Name").fill(name)
  await page.getByRole("button", { name: "Start Batch" }).click()
}

test("the WS starts a named batch and signs its stages off in order", async ({
  page,
}) => {
  test.slow()

  const { project, ws, joseph } = await setUp()
  const list = `/projects/${project.id}/tools/D8.4`

  await signIn(page, ws.email)
  await page.goto(list, { waitUntil: "networkidle" })
  await expect(page.getByText("No Batches yet")).toBeVisible()

  await startBatch(page, "Main Chassis Frame")
  await expect(page).toHaveURL(/\?cycle=1$/)

  // The six stages come filled in with their work and tools.
  await expect(
    page.getByLabel("Process Description, row 1", { exact: true })
  ).toHaveValue("Cut all raw steel to length per Cut List.")

  // Stage 1 is signed once it has a technician and a date; stage 2 waits.
  await expect(
    page.getByRole("button", { name: "Sign Supervisor Sign-off, row 1" })
  ).toHaveCount(0)
  await choose(page, "Assigned To, row 1", joseph.name)
  await pickDate(page, "Date Completed, row 1", "2027-07-05")
  await choose(page, "Assigned To, row 2", joseph.name)
  await pickDate(page, "Date Completed, row 2", "2027-07-06")
  await expect(page.getByText("✓ Saved")).toBeVisible()

  await page
    .getByRole("button", { name: "Sign Supervisor Sign-off, row 1" })
    .click({ timeout: 30_000 })
  await expect(page.getByText(`Signed by ${ws.name} on`)).toBeVisible({
    timeout: 30_000,
  })
  await expect(
    page.getByRole("button", { name: "Sign Supervisor Sign-off, row 2" })
  ).toBeVisible()

  // A signed stage reads as signed and is no longer edited.
  await expect(
    page.getByLabel("Process Description, row 1", { exact: true })
  ).toHaveCount(0)

  // The QC hold's second question shows once the batch needs a check.
  await choose(page, QC_REQUIRED, "Yes", false)
  await expect(
    page.getByText("If Yes, is the QC Log signed and attached?")
  ).toBeVisible()
  await expect(page.getByText("✓ Saved")).toBeVisible()

  // Back on the list, the batch shows its signed stages; a second batch of
  // the same name, in any case, is refused.
  await page.goto(list, { waitUntil: "networkidle" })
  await expect(page.getByText("1 of 6 signed")).toBeVisible()
  await startBatch(page, "main chassis frame")
  await expect(
    page.getByText("There is already a Batch named main chassis frame")
  ).toBeVisible()

  // At 375px nothing scrolls sideways.
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`${list}?cycle=1`, { waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
