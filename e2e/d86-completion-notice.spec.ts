import { expect, test, type Page } from "@playwright/test"

import {
  addRecord,
  giveRoles,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"
import { pickDate } from "./support/pick-date"

const BATCH = "Main Chassis Frame"

const CLOSED =
  "Is Phase 8 officially closed, and is the physical unit handed over for Phase 9 Testing?"

// A Tier 1 project with D7.7 locked, one batch's D8.4 traveler locked and
// its D8.5 clearing it, so D8.6 can be closed. Its Workshop Supervisor,
// QA Officer and Lead Engineer.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const ws = await makeQualified(`Daniel ${tag()}`, ["WS"])
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])
  const le = await makeQualified(`Efua ${tag()}`, ["LE"])

  await giveRoles(ws.id, project.id, ["WS"])
  await giveRoles(qa.id, project.id, ["QA"])
  await giveRoles(le.id, project.id, ["LE"])
  await addRecord(project.id, "D7.7", "locked")
  await addRecord(project.id, "D8.4", "locked", {
    payload: { batchName: BATCH },
  })
  await addRecord(project.id, "D8.5", "locked", {
    payload: { batchName: BATCH, cleared: "Yes" },
  })

  return { project, ws, qa, le }
}

async function pageFor(page: Page, email: string, path: string) {
  await signIn(page, email)
  await page.goto(path, { waitUntil: "networkidle" })
}

async function choose(page: Page, label: string, option: string, exact = true) {
  await page.getByLabel(label, { exact }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

// The Status of a row of the WS's checklist (`table` 0) or the QA's (1).
async function status(page: Page, table: number, row: number, option: string) {
  await page
    .getByLabel(`Status, row ${row}`, { exact: true })
    .nth(table)
    .click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("the WS closes fabrication, the QA Officer then the Lead Engineer sign it", async ({
  browser,
}) => {
  test.slow()

  const { project, ws, qa, le } = await setUp()
  const path = `/projects/${project.id}/tools/D8.6`

  const wsPage = await (await browser.newContext()).newPage()

  await pageFor(wsPage, ws.email, path)

  // The QA's row, below the WS's three, is greyed for the WS.
  await expect(wsPage.getByLabel("Status, row 1").nth(1)).toBeDisabled()

  for (const row of [1, 2, 3]) {
    await status(wsPage, 0, row, "Done")
  }

  await wsPage
    .getByLabel("Physical Location of Finished Machine", { exact: false })
    .fill("Testing Bay 2")
  await pickDate(wsPage, "Target Testing Start Date", "2099-07-06")
  await choose(wsPage, CLOSED, "Yes", false)
  await expect(wsPage.getByText("✓ Saved")).toBeVisible()
  await wsPage
    .getByRole("button", { name: "Sign Supervisor Signature" })
    .click()
  await expect(wsPage.getByText(/Signed by Daniel/)).toBeVisible({
    timeout: 30_000,
  })
  await wsPage.getByRole("button", { name: "Submit for approval" }).click()
  await expect(wsPage.getByText("Submitted.")).toBeVisible()

  const qaPage = await (await browser.newContext()).newPage()

  await pageFor(qaPage, qa.email, path)

  // Signed only with the rework item Done.
  await qaPage
    .getByRole("button", { name: "Sign QA Officer Signature" })
    .click()
  await expect(
    qaPage.getByText("Mark the rework item Done before signing").first()
  ).toBeVisible({ timeout: 30_000 })

  // The WS's rows are greyed for the QA.
  await expect(qaPage.getByLabel("Status, row 1").first()).toBeDisabled()
  await status(qaPage, 1, 1, "Done")
  await expect(qaPage.getByText("✓ Saved")).toBeVisible()
  await qaPage
    .getByRole("button", { name: "Sign QA Officer Signature" })
    .click()
  await expect(qaPage.getByText(/Signed by Mavis/)).toBeVisible({
    timeout: 30_000,
  })

  const lePage = await (await browser.newContext()).newPage()

  await pageFor(lePage, le.email, path)
  await lePage
    .getByRole("button", { name: "Sign Head of Operations Signature" })
    .click()
  await expect(lePage.getByText("Locked").first()).toBeVisible({
    timeout: 30_000,
  })

  await lePage.setViewportSize({ width: 375, height: 800 })
  await lePage.goto(path, { waitUntil: "networkidle" })
  expect(await sidewaysScroll(lePage)).toBeLessThanOrEqual(0)
})
